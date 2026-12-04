// Build the clockwork toy's model spec from the numbers measured off the reference sheet.
//
// Every size below comes from out/reference-by-material.md (the mask analysis of refs/turnaround.png
// in world metres: span 0.2231, height 0.2921, length 0.2000 m). The parts are written in the
// neko-studio part language (lofts, cones, boxes), so `autofit`, `score` and `profile` can measure
// and move them; nothing here is a pasted mesh.
//
//   node build-spec.mjs <project dir>     writes spec.json through the real CLI (set-spec)
//
// Axes, as the studio uses them: +X = the subject's left, +Y = up, +Z = its front.
//
// The front and side views agree on the object's layout. The generated sheet's top view does not: it
// puts the head's centre at z +0.080 and the antenna at z +0.050, where the side view (which agrees
// with the front view) puts them at z +0.025 and +0.021. That is a 55 mm and 30 mm contradiction
// inside one generated sheet, so this spec follows front + side, and the top view is used only where
// it is the sole evidence (the key's bow width, the arms' depth). out/measurements.md records both
// scores: all four views as drawn, and the three that agree.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const projectDir = process.argv[2];
if (!projectDir) throw new Error('usage: node build-spec.mjs <project dir>');

const r5 = (v) => Math.round(v * 1e5) / 1e5;
/** A cross-section of a loft in metres: z along the part's axis, w across, ht/hb up/down from y. */
const sec = (z, w, ht, hb, y, n = 2.2) => ({ z: r5(z), w: r5(w), ht: r5(ht), hb: r5(hb), y: r5(y), n });
/** The same for a part turned to stand up (rot [-90,0,0]): sections given as (y, w, halfDepth). */
const up = ([y, w, hd, xOffset = 0, n = 2.2]) => sec(y, w, hd, hd, xOffset, n);

const materials = {
  // the reference's own palette, measured (out/measurements.md)
  tin: { color: '#396f66', metal: 0.25, rough: 0.55 },       // teal enamel
  tin_dark: { color: '#20473f', metal: 0.2, rough: 0.6 },
  brass: { color: '#bb8645', metal: 0.85, rough: 0.32 },     // bright brass
  brass_dark: { color: '#7b532b', metal: 0.8, rough: 0.45 }, // tarnished brass
  copper: { color: '#9f673d', metal: 0.75, rough: 0.38 },    // copper
  rivet: { color: '#d9b676', metal: 0.9, rough: 0.25 },
  glass: { color: '#343729', metal: 0.1, rough: 0.08 },
  eye: { color: '#ffb648', metal: 0, rough: 0.3, emissive: '#ff9a20' },
  sole: { color: '#5c4a30', metal: 0.3, rough: 0.7 },
};

// ---------- measured landmarks (m; x=0 centre, +z front, floor y=-0.14605) ----------
const yFloor = -0.14605;
const yFootTop = -0.104;   // front view: the feet end and the ankle narrows here
const ySkirtRim = -0.088;  // front view: one run, ±0.061 (the skirt's bottom rim)
const yBodyBottom = -0.072;
const yBodyTop = 0.030;
const yHeadBottom = 0.040;
const yHeadTop = 0.104;
const zBodyBack = -0.040, zBodyFront = 0.092;

const parts = [];

// ---------- the tin body ----------
// front view: +/-0.072 from y -0.072 to -0.024, rounding in to +/-0.049 at y 0.030 and to +/-0.061 at
// y -0.088 (the skirt's rim). Side view: z -0.045 .. 0.096 at mid height. So the tin is a rounded
// barrel 0.144 across, 0.100 tall and 0.141 deep.
parts.push({
  id: 'tin', type: 'loft', material: 'tin', group: 'body', segments: 44, smooth: true,
  pos: [0, 0, 0.0255],
  sections: [
    sec(-0.0705, 0.040, 0.020, 0.020, -0.020, 2.4),
    sec(-0.0655, 0.098, 0.034, 0.034, -0.020, 2.6),
    sec(-0.0560, 0.124, 0.044, 0.044, -0.022, 2.8),
    sec(-0.0400, 0.142, 0.054, 0.054, -0.023, 3.0),
    sec(-0.0150, 0.150, 0.058, 0.058, -0.022, 3.2),
    sec(0.0150, 0.150, 0.058, 0.058, -0.022, 3.2),
    sec(0.0400, 0.142, 0.054, 0.054, -0.023, 3.0),
    sec(0.0570, 0.116, 0.042, 0.042, -0.022, 2.8),
    sec(0.0660, 0.082, 0.029, 0.029, -0.020, 2.6),
    sec(0.0705, 0.036, 0.013, 0.013, -0.020, 2.4),
  ],
});

// the tin's shoulders: the width falls from +/-0.072 to +/-0.049 between y -0.010 and 0.030
parts.push({
  id: 'shoulder', type: 'loft', material: 'tin', group: 'body', segments: 40, smooth: true,
  rot: [-90, 0, 0], pos: [0, 0, 0.0255],
  sections: [
    up([-0.030, 0.142, 0.070]),
    up([-0.014, 0.142, 0.070]),
    up([0.000, 0.130, 0.064]),
    up([0.014, 0.110, 0.054]),
    up([0.030, 0.098, 0.048]),
  ],
});

// a brass band round the waist (the reference's horizontal seam near y -0.018)
parts.push({
  id: 'waist_band', type: 'loft', material: 'brass_dark', group: 'body', segments: 40, smooth: true,
  rot: [-90, 0, 0], pos: [0, 0, 0.0255],
  sections: [up([-0.0080, 0.1465, 0.0725]), up([-0.0010, 0.1520, 0.0750]), up([0.0050, 0.1465, 0.0725])],
});

// the porthole on the chest: a brass ring with a dark lens (front view: centred, y -0.010..0.020)
parts.push({
  id: 'porthole', type: 'loft', material: 'brass', group: 'body', segments: 32, smooth: true,
  pos: [0, 0.002, 0.062],
  sections: [sec(-0.016, 0.060, 0.030, 0.030, 0), sec(-0.004, 0.070, 0.035, 0.035, 0), sec(0.008, 0.064, 0.032, 0.032, 0), sec(0.015, 0.048, 0.024, 0.024, 0)],
});
parts.push({
  id: 'lens', type: 'loft', material: 'glass', group: 'body', segments: 28, smooth: true,
  pos: [0, 0.002, 0.066],
  sections: [sec(-0.004, 0.046, 0.023, 0.023, 0), sec(0.006, 0.046, 0.023, 0.023, 0), sec(0.010, 0.032, 0.016, 0.016, 0)],
});

// ---------- the skirt: +/-0.061 at its rim (y -0.088), rounding out into the tin ----------
parts.push({
  id: 'skirt', type: 'loft', material: 'brass_dark', group: 'skirt', segments: 36, smooth: true,
  rot: [-90, 0, 0], pos: [0, 0, 0.0215],
  sections: [
    up([-0.0900, 0.126, 0.050]),
    up([-0.0855, 0.136, 0.055]),
    up([-0.0800, 0.148, 0.060]),
    up([-0.0730, 0.152, 0.062]),
  ],
});

// ---------- the head: a copper ball 0.108 across, centred (0, 0.050, 0.024) ----------
parts.push({
  id: 'head', type: 'loft', material: 'copper', group: 'head', segments: 36, smooth: true,
  pos: [0, 0.050, 0.024],
  sections: [
    sec(-0.054, 0.024, 0.012, 0.012, 0),
    sec(-0.048, 0.064, 0.032, 0.032, 0),
    sec(-0.034, 0.092, 0.046, 0.046, 0),
    sec(-0.014, 0.108, 0.054, 0.054, 0),
    sec(0.012, 0.108, 0.054, 0.054, 0),
    sec(0.032, 0.094, 0.047, 0.047, 0),
    sec(0.046, 0.070, 0.035, 0.035, 0),
    sec(0.054, 0.032, 0.016, 0.016, 0),
  ],
});

// the neck: a short brass collar between the shoulders and the head
parts.push({
  id: 'neck', type: 'loft', material: 'brass_dark', group: 'head', segments: 20, smooth: true,
  rot: [-90, 0, 0], pos: [0, 0, 0.024],
  sections: [up([0.022, 0.066, 0.033]), up([0.030, 0.058, 0.029]), up([0.042, 0.074, 0.037])],
});

// the face plate on the front of the head, with two glowing eyes
parts.push({
  id: 'face_ring', type: 'loft', material: 'brass', group: 'head', segments: 32, smooth: true,
  pos: [0, 0.048, 0.058],
  sections: [sec(-0.012, 0.066, 0.033, 0.033, 0), sec(-0.002, 0.072, 0.036, 0.036, 0), sec(0.006, 0.062, 0.031, 0.031, 0), sec(0.010, 0.046, 0.023, 0.023, 0)],
});
for (const sx of [-1, 1]) {
  parts.push({
    id: `eye_${sx > 0 ? 'l' : 'r'}`, type: 'loft', material: 'eye', group: 'head', segments: 16, smooth: true,
    pos: [sx * 0.019, 0.052, 0.066],
    sections: [sec(-0.004, 0.018, 0.009, 0.009, 0), sec(0.003, 0.020, 0.010, 0.010, 0), sec(0.006, 0.010, 0.005, 0.005, 0)],
  });
}

// the antenna: a thin brass stalk with a small ball, up to the top of the figure at y 0.146
parts.push({
  id: 'antenna', type: 'loft', material: 'brass', group: 'head', segments: 14, smooth: true,
  rot: [-90, 0, 0], pos: [0, 0, 0.024],
  sections: [up([0.0960, 0.020, 0.010]), up([0.1040, 0.012, 0.006]), up([0.1280, 0.010, 0.005]), up([0.1340, 0.017, 0.0085]), up([0.1400, 0.012, 0.006]), up([0.1460, 0.006, 0.003])],
});

// ---------- arms: a shoulder ball, a short sleeve, a mitten hand ----------
// front view: the arm leaves the tin near y -0.024 at x 0.086 and reaches x 0.099 at y -0.032;
// the mitten is the widest point of the figure, x 0.079..0.111 at y -0.048..-0.064.
for (const sx of [-1, 1]) {
  const side = sx > 0 ? 'l' : 'r';
  parts.push({
    id: `shoulder_${side}`, type: 'loft', material: 'copper', group: 'arm', segments: 18, smooth: true,
    pos: [sx * 0.0845, -0.018, 0.004],
    sections: [sec(-0.014, 0.026, 0.010, 0.010, 0), sec(-0.002, 0.030, 0.012, 0.012, 0), sec(0.010, 0.026, 0.011, 0.011, 0)],
  });
  parts.push({
    id: `arm_${side}`, type: 'loft', material: 'brass', group: 'arm', segments: 16, smooth: true,
    rot: [-90, 0, sx * 8], pos: [sx * 0.089, 0, 0.004],
    // the sleeve starts inside the shoulder ball (y -0.008, i.e. above the joint) so they are one body
    sections: [up([-0.008, 0.022, 0.011]), up([-0.030, 0.021, 0.0105]), up([-0.044, 0.020, 0.010]), up([-0.056, 0.019, 0.0095])],
  });
  parts.push({
    id: `hand_${side}`, type: 'loft', material: 'brass', group: 'arm', segments: 22, smooth: true,
    pos: [sx * 0.095, -0.057, -0.016],
    sections: [
      sec(-0.016, 0.024, 0.012, 0.012, 0, 2.4),
      sec(-0.006, 0.032, 0.019, 0.015, 0, 2.6),
      sec(0.006, 0.032, 0.019, 0.015, 0, 2.6),
      sec(0.016, 0.024, 0.013, 0.010, 0, 2.4),
    ],
  });
}

// ---------- legs and the bell feet ----------
// front view: a thin leg (x 0.020..0.047) from y -0.104 to the skirt; the foot is a bell 0.061 wide,
// 0.070 deep at the floor and 0.025 wide at the ankle. Side view: z -0.013..0.057 at the floor.
for (const sx of [-1, 1]) {
  const side = sx > 0 ? 'l' : 'r';
  parts.push({
    id: `leg_${side}`, type: 'loft', material: 'brass_dark', group: 'leg', segments: 16, smooth: true,
    rot: [-90, 0, 0], pos: [sx * 0.034, 0, 0.022],
    sections: [up([-0.1060, 0.024, 0.012]), up([-0.0980, 0.026, 0.013]), up([-0.0880, 0.030, 0.015])],
  });
  parts.push({
    id: `foot_${side}`, type: 'loft', material: 'brass', group: 'leg', segments: 26, smooth: true,
    rot: [-90, 0, 0], pos: [sx * 0.034, 0, 0.022],
    sections: [
      up([-0.1455, 0.060, 0.0355, 0, 3.2]),
      up([-0.1330, 0.055, 0.0320, 0, 3.0]),
      up([-0.1180, 0.042, 0.0230, 0, 2.6]),
      up([-0.1040, 0.025, 0.0125, 0, 2.4]),
    ],
  });
  parts.push({
    id: `sole_${side}`, type: 'box', material: 'sole', group: 'leg',
    pos: [sx * 0.034, -0.1435, 0.022], size: [0.056, 0.009, 0.066], bevel: 0.003,
  });
}

// ---------- the winding key on the back ----------
// side view: the bow is a vertical disc at z -0.059..-0.100 (0.041 deep), y -0.056..0.024 (0.080
// tall); the shaft runs from the tin's back (z -0.045) to the bow.
parts.push({
  id: 'key_shaft', type: 'loft', material: 'brass', group: 'key', segments: 14, smooth: true,
  pos: [0, -0.016, 0],
  sections: [sec(-0.030, 0.022, 0.011, 0.011, 0), sec(-0.048, 0.019, 0.0095, 0.0095, 0), sec(-0.064, 0.024, 0.012, 0.012, 0)],
});
parts.push({
  id: 'key_bow', type: 'loft', material: 'brass', group: 'key', segments: 30, smooth: true,
  pos: [0, -0.016, 0],
  sections: [sec(-0.064, 0.062, 0.031, 0.040, 0, 3.2), sec(-0.080, 0.068, 0.034, 0.042, 0, 3.2), sec(-0.098, 0.060, 0.030, 0.039, 0, 3.2)],
});
parts.push({
  id: 'key_hub', type: 'loft', material: 'brass_dark', group: 'key', segments: 20, smooth: true,
  pos: [0, -0.016, 0],
  sections: [sec(-0.072, 0.030, 0.015, 0.015, 0), sec(-0.098, 0.024, 0.012, 0.012, 0)],
});

// ---------- rivets: a ring of them round the waist band ----------
// Placed on the band's own superellipse cross-section (not on an approximate circle), sunk 3 mm into it,
// so every rivet is attached to the body by construction. Angles are degrees around the barrel.
const superAt = (deg, w, ht, hb, n, yOff) => {
  const th = (deg * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), e = 2 / n;
  return [Math.sign(c) * Math.abs(c) ** e * (w / 2), yOff + Math.sign(sn) * Math.abs(sn) ** e * (sn >= 0 ? ht : hb)];
};
// the outward normal of the superellipse at a point (|x/a|^n + |y/b|^n = 1)
const superNormal = (deg, w, ht, hb, n) => {
  const th = (deg * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th);
  const a = w / 2, b = sn >= 0 ? ht : hb;
  const nx = (n * Math.abs(c) ** (n - 1) * Math.sign(c)) / a, ny = (n * Math.abs(sn) ** (n - 1) * Math.sign(sn)) / b;
  const L = Math.hypot(nx, ny) || 1;
  return [nx / L, ny / L];
};
// the waist band's sections (w 0.147, ht/hb 0.0725, n 2.2, centred at y 0)
for (let i = 0; i < 14; i++) {
  const deg = (i / 14) * 360;
  const [sx0, sy0] = superAt(deg, 0.1520, 0.0750, 0.0750, 2.2, 0);
  const [nx, ny] = superNormal(deg, 0.1520, 0.0750, 0.0750, 2.2);
  parts.push({
    id: `rivet_${i}`, type: 'loft', material: 'rivet', group: 'body', segments: 10, smooth: true,
    rot: [0, 0, deg - 90],
    // 4 mm into the band along its own normal, so every rivet is inside the body, not floating off it
    pos: [sx0 - nx * 0.010, sy0 - ny * 0.010, -0.0010],
    sections: [sec(-0.008, 0.012, 0.006, 0.006, 0), sec(0.000, 0.014, 0.007, 0.007, 0), sec(0.008, 0.010, 0.005, 0.005, 0)],
  });
}

// The winding key turns about the body's z axis. A hinge's limits are where value 0 and value 1 put it, so
// value 1 here is three whole turns: the scene's track winds the key up, then lets it run down.
export const rigs = {
  winder: { parts: ['key_shaft', 'key_bow', 'key_hub'], type: 'hinge', axis: [0, 0, -1], pivot: [0, -0.016, -0.045], limits: [0, 1080] },
};

export const spec = { name: 'clockwork-toy', units: 'm', materials, parts, rigs };

const cand = path.join(projectDir, 'spec.candidate.json');
fs.writeFileSync(cand, JSON.stringify(spec, null, 2));
const cli = path.resolve(import.meta.dirname, '../../bin/neko3d.js');
execFileSync('node', [cli, projectDir, 'set-spec', '@' + cand], { stdio: 'inherit' });
console.log('wrote', path.join(projectDir, 'spec.json'), `(${parts.length} parts)`);
