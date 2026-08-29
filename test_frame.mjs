import assert from 'node:assert/strict';
import { poseFromEyes, sampleCorners, keyOut, smartFit, decomposeMatrix, eulerFromLandmarks } from './src/frame.js';
import { measureFrame, largestComponent, fillHoles } from './src/measure.js';

// eyes level, 100px apart in a 200x100 frame
let p = poseFromEyes({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }, 200, 100);
assert.deepEqual([p.cx, p.cy, p.angle, p.eyeSpan], [100, 50, 0, 100]);

// head tilted 45 deg
p = poseFromEyes({ x: 0, y: 0 }, { x: 1, y: 1 }, 100, 100);
assert.ok(Math.abs(p.angle - Math.PI / 4) < 1e-9);

// 2x2 white image with one red pixel: corners read white, keyOut cuts 3
const px = new Uint8ClampedArray([
  255, 255, 255, 255, 255, 255, 255, 255,
  255, 255, 255, 255, 10, 0, 0, 255,
]);
assert.deepEqual(sampleCorners(px, 2, 2), [194, 191, 191]); // red corner drags the mean
assert.equal(keyOut(px, [255, 255, 255], 30), 3);
assert.equal(px[15], 255); // red pixel survives

// decomposeMatrix: identity -> no translation, no rotation, unit scale
let d = decomposeMatrix([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
assert.deepEqual([d.x, d.y, d.z], [0, 0, 0]);
assert.ok(Math.abs(d.rx) < 1e-9 && Math.abs(d.ry) < 1e-9 && Math.abs(d.rz) < 1e-9);
assert.ok(Math.abs(d.scale - 1) < 1e-9);

// decomposeMatrix: 90deg yaw about Y (column-major), translated
d = decomposeMatrix([0,0,-1,0, 0,1,0,0, 1,0,0,0, 3,0,0,1]);
assert.ok(Math.abs(d.ry - Math.PI / 2) < 1e-6);
assert.equal(d.x, 3);

// build a minimal landmark set (only the indices the helpers read)
const mk = pts => { const a = []; for (const [i, x, y, z = 0] of pts) a[i] = { x, y, z }; return a; };
const face = mk([
  [33, 0.35, 0.45], [263, 0.65, 0.45],   // eye corners, level, span .30
  [234, 0.25, 0.5], [454, 0.75, 0.5],    // cheeks, face width .50
  [168, 0.5, 0.44],                       // brow, slightly above eye line
  [1, 0.5, 0.55], [10, 0.5, 0.2], [152, 0.5, 0.9],
]);

// smartFit: face width .50, target frame width .94*.50=.47; eyeSpan*spanRatio = .30*1.55
const fit = smartFit(face, { spanRatio: 1.55, yRatio: -0.09 }, 1, 1);
assert.ok(fit.w >= 0.6 && fit.w <= 1.6);
assert.ok(Math.abs(fit.w - (0.47 / (0.30 * 1.55))) < 0.02);
assert.equal(fit.h, 1);

// eulerFromLandmarks: symmetric face -> near-zero yaw
let e = eulerFromLandmarks(face);
assert.ok(Math.abs(e.yaw) < 0.05);
// nose pushed right -> positive yaw
e = eulerFromLandmarks(mk([[33,0.35,0.45],[263,0.65,0.45],[1,0.62,0.55],[10,0.5,0.2],[152,0.5,0.9]]));
assert.ok(e.yaw > 0.1);

// ---- largestComponent / fillHoles ----
{
  const w = 20, h = 10;
  const m = new Uint8Array(w * h);
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) m[y * w + x] = 1;     // 3x3 blob (left lens)
  for (let y = 1; y <= 3; y++) for (let x = 15; x <= 17; x++) m[y * w + x] = 1;   // 3x3 blob (right lens)
  m[8 * w + 8] = 1;                                                              // stray 1px noise speck
  const kept = largestComponent(m, w, h);
  assert.equal(kept[8 * w + 8], 0, 'stray speck dropped');
  assert.equal(kept[2 * w + 2], 1, 'left blob kept');
  assert.equal(kept[2 * w + 16], 1, 'comparably-sized second blob (the other lens) also kept');
  assert.equal(kept.reduce((a, b) => a + b, 0), 18);
}
{
  const w = 10, h = 10;
  const m = new Uint8Array(w * h);
  for (let y = 2; y <= 6; y++) for (let x = 2; x <= 6; x++) {
    if (x === 2 || x === 6 || y === 2 || y === 6) m[y * w + x] = 1;             // hollow square ring
  }
  const filled = fillHoles(m, w, h);
  assert.equal(filled[4 * w + 4], 1, 'enclosed hole filled');
  assert.equal(filled[0], 0, 'outer background untouched');
}

// ---- measureFrame ----
// synthesize a 360x150 photo of two lens blobs (SAM returns them solid-filled).
// frame band = brown [110,70,45], lens interior = light [210,210,210], outside = skin.
function synth(kind) {
  const W = 360, H = 150, cy = 75, data = new Uint8ClampedArray(W * H * 4), mask = new Uint8Array(W * H);
  const set = (x, y, c) => { const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; };
  for (let i = 0; i < W * H; i++) set(i % W, (i / W) | 0, [235, 200, 175]);      // skin
  for (const cxL of [110, 250]) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let inside, band;
      if (kind === 'square') {
        const dx = Math.abs(x - cxL), dy = Math.abs(y - cy);
        inside = dx <= 40 && dy <= 32;
        band = inside && (dx > 34 || dy > 26);
      } else {
        const n = ((x - cxL) / 40) ** 2 + ((y - cy) / 32) ** 2;
        inside = n <= 1; band = inside && n > 0.68;
      }
      if (!inside) continue;
      mask[y * W + x] = 1;
      set(x, y, band ? [110, 70, 45] : [210, 210, 210]);
    }
  }
  return { img: { data, width: W, height: H }, mask, W, H };
}

let g = synth('round');
let mf = measureFrame(g.img, g.mask, g.W, g.H, null);
assert.equal(mf.ok, true);
assert.equal(mf.shape, 'round');
assert.ok(mf.frameColor.match(/^#[0-9a-f]{6}$/));
// detected frame colour should be brownish (r > b), not black
const fr = parseInt(mf.frameColor.slice(1, 3), 16), fb = parseInt(mf.frameColor.slice(5, 7), 16);
assert.ok(fr > fb && fr > 60, 'frame colour reads brown, got ' + mf.frameColor);
assert.ok(mf.rim >= 0.4 && mf.rim <= 2.4);

g = synth('square');
mf = measureFrame(g.img, g.mask, g.W, g.H, null);
assert.equal(mf.shape, 'square');

// SAM commonly masks only the rim and leaves a transparent lens unmasked (a hollow
// ring, not a filled blob). Without hole-filling that reads as low fill + high corner
// fill -> misclassified 'cat'; measureFrame should still get 'square' right.
function synthHollow(kind) {
  const W = 360, H = 150, cy = 75, data = new Uint8ClampedArray(W * H * 4), mask = new Uint8Array(W * H);
  const set = (x, y, c) => { const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; };
  for (let i = 0; i < W * H; i++) set(i % W, (i / W) | 0, [235, 200, 175]);
  for (const cxL of [110, 250]) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let inside, band;
      if (kind === 'square') {
        const dx = Math.abs(x - cxL), dy = Math.abs(y - cy);
        inside = dx <= 40 && dy <= 32;
        band = inside && (dx > 34 || dy > 26);
      } else {
        const n = ((x - cxL) / 40) ** 2 + ((y - cy) / 32) ** 2;
        inside = n <= 1; band = inside && n > 0.68;
      }
      if (!inside) continue;
      set(x, y, band ? [110, 70, 45] : [210, 210, 210]);
      if (band) mask[y * W + x] = 1;   // interior left unmasked, like a real transparent lens
    }
  }
  return { img: { data, width: W, height: H }, mask, W, H };
}

const gHollow = synthHollow('square');
const mfHollow = measureFrame(gHollow.img, gHollow.mask, gHollow.W, gHollow.H, null);
assert.equal(mfHollow.shape, 'square', 'hollow (rim-only) mask still reads as square once the lens hole is filled');

// garbage mask (a few scattered pixels) -> ok:false but still a usable default
const junk = new Uint8Array(360 * 150);
for (let k = 0; k < 20; k++) junk[k * 137 % junk.length] = 1;
mf = measureFrame(g.img, junk, 360, 150, null);
assert.equal(mf.ok, false);
assert.equal(mf.shape, 'round');
assert.equal(mf.rim, 1);

console.log('ok');
