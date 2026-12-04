"""Run inside a fresh Blender process. Never import the submission script."""
import bisect
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

SECTIONS = 128
DECK_TOL = 0.01  # meters: a one-centimeter fabrication tolerance
PLACEMENT_TOL = 0.03  # meters: mounting and animation tolerance


class PathOracle:
    def __init__(self, p):
        self.p = p
        self.omega = math.tau * p['turns']
        self.k = math.log(p['radius_end'] / p['radius_start'])
        self.n = 8192
        # Integrate the analytic 3D speed with a fixed composite trapezoid rule.
        # This is independent of the candidate's mesh resolution and motion algorithm.
        self.s = [0.0]
        prev = self.speed(0)
        for i in range(1, self.n + 1):
            v = self.speed(i / self.n)
            self.s.append(self.s[-1] + (prev + v) / (2 * self.n))
            prev = v

    def radius(self, u):
        return self.p['radius_start'] * math.exp(self.k * u)

    def speed(self, u):
        return math.hypot(self.radius(u) * math.hypot(self.k, self.omega), self.p['rise'])

    def point(self, u, left=0.0, up=0.0):
        angle = self.p['theta_start'] + self.omega * u
        c, s = math.cos(angle), math.sin(angle)
        norm = math.hypot(self.k, self.omega)
        return Vector((self.radius(u) * c - left * (self.k * s + self.omega * c) / norm,
                       self.radius(u) * s + left * (self.k * c - self.omega * s) / norm,
                       self.p['z_start'] + self.p['rise'] * u + up))

    def at_distance(self, fraction):
        dist = fraction * self.s[-1]
        i = bisect.bisect_left(self.s, dist)
        if i == 0:
            return 0.0
        return (i - 1 + (dist - self.s[i - 1]) / (self.s[i] - self.s[i - 1])) / self.n


def mesh(scene, name, dg):
    obj = scene.objects.get(name)
    if obj is None:
        raise ValueError(f'{name}: missing')
    if obj.type != 'MESH' or obj.hide_render or not obj.visible_get():
        raise ValueError(f'{name}: expected a visible mesh')
    evaluated = obj.evaluated_get(dg)
    if not evaluated.data.polygons:
        raise ValueError(f'{name}: no evaluated faces')
    return obj, evaluated


def error(actual, expected):
    d = (actual - expected).length
    if not math.isfinite(d):
        raise ValueError('non-finite coordinates')
    return d


def deck(scene, oracle):
    worst = 0.0
    expected_faces = {frozenset(range(2*i, 2*i + 4)) for i in range(SECTIONS)}
    for frame in (1, 61, 121, 181, 241):
        scene.frame_set(frame)
        obj, evaluated = mesh(scene, 'DECK', bpy.context.evaluated_depsgraph_get())
        data = obj.data
        if len(data.vertices) != 2 * (SECTIONS + 1) or len(data.polygons) != SECTIONS:
            raise ValueError('DECK: expected 258 base vertices and 128 quads')
        for face in data.polygons:
            ids = list(face.vertices)
            if len(ids) != 4 or not all(a//2 == b//2 or a % 2 == b % 2
                                       for a, b in zip(ids, ids[1:] + ids[:1])):
                raise ValueError('DECK: non-quad or crossed face')
        if {frozenset(f.vertices) for f in data.polygons} != expected_faces:
            raise ValueError('DECK: the quads do not connect every adjacent cross-section')
        for i, vertex in enumerate(data.vertices):
            offset = oracle.p['width'] * (0.5 if i % 2 == 0 else -0.5)
            worst = max(worst, error(evaluated.matrix_world @ vertex.co,
                                     oracle.point((i // 2) / SECTIONS, left=offset)))
    return worst


def beacons(scene, oracle):
    count = oracle.p['beacon_count']
    names = {f'BEACON_{i:02}' for i in range(count)}
    if {o.name for o in scene.objects if o.name.startswith('BEACON_')} != names:
        raise ValueError(f'expected exactly {count} numbered BEACON_ meshes')
    expected = [oracle.point(oracle.at_distance((j + 1) / (count + 1)),
                             left=oracle.p['width'] / 2, up=0.9) for j in range(count)]
    worst = 0.0
    for frame in (1, 61, 121, 181, 241):
        scene.frame_set(frame)
        dg = bpy.context.evaluated_depsgraph_get()
        for j, point in enumerate(expected):
            _, obj = mesh(scene, f'BEACON_{j:02}', dg)
            worst = max(worst, error(obj.matrix_world.translation, point))
    return worst


def motion(scene, oracle):
    if (scene.frame_start, scene.frame_end, scene.render.fps, scene.render.fps_base) != (1, 241, 24, 1.0):
        raise ValueError('expected timeline 1–241 at 24 fps')
    worst = 0.0
    # Check every whole frame and the mid-frame between each pair. This catches
    # correct keyframes with wrong interpolation, including monotonicity at this resolution.
    for t in range(481):
        scene.frame_set(1 + t // 2, subframe=0.5 * (t % 2))
        _, obj = mesh(scene, 'SHUTTLE', bpy.context.evaluated_depsgraph_get())
        f = min(t, 480 - t) / 240
        worst = max(worst, error(obj.matrix_world.translation,
                                 oracle.point(oracle.at_distance(f), up=0.65)))
    return worst


def check(fn, limit, scene, oracle):
    try:
        distance = fn(scene, oracle)
    except ValueError as e:
        return {'pass': False, 'reason': str(e)}
    return {'pass': distance <= limit, 'max_error_m': distance, 'tolerance_m': limit}


def render(scene, path, width, height):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    scene.render.use_sequencer = False
    scene.render.use_multiview = False
    scene.render.use_border = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    if not path.is_file():
        raise RuntimeError(f'render did not produce {path}')


def render_views(scene, oracle, output):
    errors = {}
    scene.frame_set(61)
    if scene.camera is None or scene.camera.type != 'CAMERA':
        errors['beauty'] = 'no active camera'
    else:
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = 16
        scene.cycles.use_denoising = True
        scene.render.use_compositing = False
        scene.render.film_transparent = False
        render(scene, output / 'beauty.png', 960, 640)
    # Fixed geometry views + fixed lighting; not editable by the submission.
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.render.engine = 'BLENDER_WORKBENCH'
    shade = scene.display.shading
    shade.light = 'STUDIO'
    shade.color_type = 'SINGLE'
    shade.single_color = (0.62, 0.67, 0.72)
    shade.background_type = 'WORLD'
    shade.show_cavity = True
    shade.show_shadows = True
    data = bpy.data.cameras.new('Audit')
    data.type = 'ORTHO'
    camera = bpy.data.objects.new('Audit', data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    r = max(oracle.p['radius_start'], oracle.p['radius_end']) + oracle.p['width']
    data.ortho_scale = 2.9 * r
    target = Vector((0, 0, oracle.p['z_start'] + oracle.p['rise'] / 3))
    for name, offset, frame in [('reverse', (1.8, 1.4, 1.1), 1),
                                ('overhead', (0, -0.01, 3), 121)]:
        scene.frame_set(frame)
        camera.location = target + r * Vector(offset)
        camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
        render(scene, output / f'{name}.png', 720, 480)
    return errors


def main():
    params, output, mode = sys.argv[sys.argv.index('--') + 1:]
    output = Path(output)
    oracle = PathOracle(json.loads(Path(params).read_text()))
    scene = bpy.context.scene
    scores = {name: check(fn, limit, scene, oracle)
              for name, fn, limit in [('deck', deck, DECK_TOL),
                                      ('beacons', beacons, PLACEMENT_TOL),
                                      ('motion', motion, PLACEMENT_TOL)]}
    receipt = {'checks': scores, 'arc_length_m': oracle.s[-1]}
    # Keep objective evidence even if a later render fails.
    report = output / 'geometry.json'
    report.write_text(json.dumps(receipt, indent=2, allow_nan=False) + '\n')
    if mode == 'render':
        receipt['render_errors'] = render_views(scene, oracle, output)
        report.write_text(json.dumps(receipt, indent=2, allow_nan=False) + '\n')


if __name__ == '__main__':
    main()
