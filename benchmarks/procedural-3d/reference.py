"""Hand-authored calibration scene. Never include this in a model request."""
import json
import math
import random
from pathlib import Path

import bpy
from mathutils import Vector

P = json.loads(Path('/input/params.json').read_text())
R = P['radius_start']
W = P['width']
TOP = P['z_start'] + P['rise']
OMEGA = math.tau * P['turns']
K = math.log(P['radius_end'] / R)
PROBE = globals().get('CALIBRATION_PROBE')


def path(u, offset=0):
    th = P['theta_start'] + OMEGA*u
    center = Vector((R * math.exp(K*u) * math.cos(th), R * math.exp(K*u) * math.sin(th),
                     P['z_start'] + P['rise']*u))
    tangent = th + math.atan2(OMEGA, K)
    return center + offset * Vector((-math.sin(tangent), math.cos(tangent), 0))


# Numerical polyline integration, not the grader's analytic derivative.
samples = 4096
points = [path(i / samples) for i in range(samples + 1)]
lengths = [0.0]
for a, b in zip(points, points[1:]):
    lengths.append(lengths[-1] + (b - a).length)


def along(f):
    from bisect import bisect_left
    s = f * lengths[-1]
    n = bisect_left(lengths, s)
    return (n - 1 + (s - lengths[n - 1]) / (lengths[n] - lengths[n - 1])) / samples if n else 0


def mat(name, color, *, metal=0, rough=0.5, emission=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    s = m.node_tree.nodes.get('Principled BSDF')
    s.inputs['Base Color'].default_value = (*color, 1)
    s.inputs['Metallic'].default_value = metal
    s.inputs['Roughness'].default_value = rough
    s.inputs['Emission Color'].default_value = (*color, 1)
    s.inputs['Emission Strength'].default_value = emission
    return m


def finish(obj, name, material):
    obj.name = name
    obj.data.materials.append(material)
    return obj


def round_(name, material, pos, scale, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=rings, ring_count=max(8, rings//2), location=pos)
    obj = finish(bpy.context.object, name, material)
    obj.scale = scale
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def cylinder(name, material, pos, radius, depth, n=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=radius, depth=depth, location=pos)
    return finish(bpy.context.object, name, material)


def curve(name, material, points, radius, cyclic=False):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = radius
    data.bevel_resolution = 2
    s = data.splines.new('POLY')
    s.points.add(len(points)-1)
    for v, p in zip(s.points, points):
        v.co = (*p, 1)
    s.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, material)


def circle(name, material, origin, ru, rv, roll, radius):
    c, s = math.cos(roll), math.sin(roll)
    return curve(name, material, [(origin[0] + ru * math.cos(t), origin[1] + rv * math.sin(t) * c,
                                   origin[2] + rv * math.sin(t) * s)
                                  for t in (math.tau*i/96 for i in range(96))], radius, True)


def light(name, kind, pos, target, energy, color, size):
    data = bpy.data.lights.new(name, kind)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    data.energy = energy
    data.color = color
    if kind == 'AREA':
        data.shape = 'DISK'
        data.size = size
    else:
        data.shadow_soft_size = size
    return obj


bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.frame_start, scene.frame_end, scene.render.fps = 1, 241, 24
scene.unit_settings.system = 'METRIC'
stone = mat('Pearlescent limestone', (0.50, 0.67, 0.69), rough=0.35)
shadow = mat('Oxidized fascia', (0.025, 0.10, 0.115), metal=0.55)
bronze = mat('Brushed brass', (0.57, 0.28, 0.085), metal=0.69, rough=0.27)
warm = mat('Amber lamp glass', (1.0, 0.45, 0.14), emission=4.5)
moonlight = mat('Moon', (0.55, 0.79, 1), emission=2.0)
water = mat('Tidal mirror', (0.025, 0.11, 0.14), metal=0.76, rough=0.22)
nodes = water.node_tree.nodes
noise = nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 62
bump = nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.3
bump.inputs['Distance'].default_value = 0.16
coords = water.node_tree.nodes.new('ShaderNodeTexCoord')
noise.inputs['Scale'].default_value = 1.7
water.node_tree.links.new(coords.outputs['Object'], noise.inputs['Vector'])
water.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
water.node_tree.links.new(bump.outputs['Normal'], nodes.get('Principled BSDF').inputs['Normal'])

faces = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(128)]
vertices = [path(i / 128, edge * W * (0.55 if PROBE == 'wide_deck' else 0.5))
            for i in range(129) for edge in (1, -1)]
mesh = bpy.data.meshes.new('Continuous stone sweep')
if PROBE == 'bow_tie':
    faces[54] = (108, 109, 110, 111)
mesh.from_pydata(vertices, [], faces)
mesh.update()
deck = bpy.data.objects.new('DECK', mesh)
bpy.context.collection.objects.link(deck)
mesh.materials.append(stone)
mesh.materials.append(shadow)
solid = deck.modifiers.new('Structural depth', 'SOLIDIFY')
solid.thickness = 0.31
solid.material_offset_rim = 1
bevel = deck.modifiers.new('Soft stone edge', 'BEVEL')
bevel.width = 0.025
bevel.segments = 2
for edge in (-1, 1):
    for dz, rad, material in ((-0.13, 0.04, bronze), (0.70, 0.045, bronze)):
        curve('Continuous railing', material,
              [path(i/256, W*0.48*edge) + Vector((0, 0, dz)) for i in range(257)], rad)
    for i in range(1, 81):
        v = path(i/82, W * 0.48 * edge)
        cylinder('Railing spindle', bronze, v + Vector((0, 0, 0.34)), 0.025, 0.72, 8)
for i in range(17):
    p = path(along((i + 0.50) / 17))
    cylinder('Pier', shadow, (p.x, p.y, (p.z - 0.30)/2), 0.15, p.z - 0.30)
    cylinder('Pier collar', bronze, (p.x, p.y, p.z - 0.44), 0.25, 0.16)

count = P['beacon_count']
for j in range(count):
    f = (j+1) / (count+1)
    p = path(f if PROBE == 'uniform_parameter' else along(f), W*0.5) + Vector((0, 0, 0.9))
    round_(f'BEACON_{j:02}', warm, p, (0.115, 0.115, 0.17))
    for dz in (-0.16, 0.16):
        cylinder('Lantern cap', bronze, p + Vector((0, 0, dz)), 0.14, 0.045, 12)
    light('Beacon pool', 'POINT', p + Vector((0, 0, 0.04)), (0, 0, 0), 23, (1.0, .33, .09), 0.14)

carriage = round_('SHUTTLE', warm, (0, 0, 0), (0.25, 0.25, 0.32))
# Parent the trim to the mesh with an inverse scale for the lantern's ellipsoid.
local = bpy.data.objects.new('Shuttle trim rig', None)
bpy.context.collection.objects.link(local)
local.parent = carriage
local.scale = tuple(1 / x for x in carriage.scale)
for z in (-0.29, 0.29):
    obj = cylinder('Carriage rim', bronze, (0, 0, z), 0.30, 0.065)
    obj.parent = local
for angle in (0, math.pi / 3, 2 * math.pi / 3):
    obj = circle('Carriage gimbal', bronze, (0, 0, 0), .29, .35, math.pi/2, .023)
    obj.rotation_euler.z = angle
    obj.parent = local
for frame in range(1, 242):
    f = min(frame-1, 241-frame) / 120
    u = f if PROBE == 'uniform_parameter' else along(f)
    carriage.location = path(u) + Vector((0, 0, 0.65))
    carriage.keyframe_insert(data_path='location', frame=frame)
for fc in carriage.animation_data.action.layers[0].strips[0].channelbag(carriage.animation_data.action_slot).fcurves:
    for key in fc.keyframe_points:
        key.interpolation = 'LINEAR'

# Lighthouse-like instrument on a low concentric plinth, with open brass rings.
for z, radius, height, material in ((0.12, 3.17, 0.34, shadow), (0.34, 2.67, 0.16, stone),
                                     (0.48, 2.32, 0.12, bronze), (TOP-0.35, 2.0, 0.64, shadow),
                                     (TOP, 2.12, 0.14, stone)):
    cylinder('Observatory terrace', material, (0, 0, z), radius, height, 96)
for i in range(8):
    a = math.tau * i / 8
    cylinder('Tower colonnade', stone, (1.62 * math.cos(a), 1.62 * math.sin(a), TOP/2), 0.14, TOP)
end = path(1)
centerline = [end * f + Vector((0, 0, TOP * (1-f))) for f in (0.38, 1.02)]
# Keep the bridge surface flush with the terminal cross-section.
a, b = centerline
v = b - a
bpy.ops.mesh.primitive_cube_add(size=1, location=(a+b)/2 - Vector((0, 0, .145)))
obj = finish(bpy.context.object, 'Arrival bridge deck', stone)
obj.scale = (v.length, W*.86, .28)
obj.rotation_euler.z = math.atan2(v.y, v.x)
origin = (0, 0, TOP + 2.05)
for i, angle in enumerate((0.10, 0.86, 1.41)):
    circle('Armillary ring', bronze, origin, 1.67+i*0.16, 1.67+i*0.16, angle, .05)
round_('Instrument heart', warm, origin, (.65, .65, .65), 32)
light('Instrument glow', 'POINT', origin, (0, 0, 0), 300, (1, .42, .15), .65)

bpy.ops.mesh.primitive_plane_add(size=650, location=(0, 0, -.06))
finish(bpy.context.object, 'Tidal water', water)
rng = random.Random(381)
for i in range(38):
    theta = rng.uniform(0.20, 2.76)
    r = R*rng.uniform(1.92, 3.5)
    f = rng.uniform(.6, 1.85)
    round_('Basalt tidal stacks', shadow, (r*math.cos(theta), r*math.sin(theta), -.2),
           (f*1.6, f, f*rng.uniform(.55, 2.0)), rings=10)

# Distant emissive moon counterbalances the near rail. Camera-side fixtures remain warm.
round_('Low tide moon', moonlight, (-29, 31, 5.7), (2.55, 2.55, 2.55), 40)
light('Soft moon key', 'AREA', (-9, 7, 16), (0, 0, 1), 3100, (.48, .70, 1), 11)
light('Warm edge', 'AREA', (9, 3, 10), (0, 0, 3), 1100, (1, .60, .34), 8)
light('Pale sky fill', 'AREA', (-4, -9, 6), (0, 0, 1), 550, (.34, .67, 1), 7)
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value = (.048, .085, .155, 1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value = .34
view = bpy.data.cameras.new('Blue hour')
view.lens = 43
camera = bpy.data.objects.new('Blue hour', view)
bpy.context.collection.objects.link(camera)
camera.location = (1.47*R, -2.86*R, 1.47*R)
camera.rotation_euler = (Vector((0, 0, TOP*0.58)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
if PROBE != 'no_camera':
    scene.camera = camera
scene.frame_set(61)
bpy.ops.wm.save_as_mainfile(filepath='/output/scene.blend')
