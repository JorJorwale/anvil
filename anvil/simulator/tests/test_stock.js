// Stock engine checks: volumes against hand-worked answers, surface closed, timing
const { Stock, profileFromDesc } = require('../js/stock.js');
let fails = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };
const pct = (a, b) => (100 * (a - b) / b).toFixed(1) + '%';

// block 100 x 60 x 30 (z up), tool axis +Z (tip below, shank up)
const h = 0.4, up = [0, 0, 1];
let s = new Stock([0, 0, 0], [100, 60, 30], h);
const V0 = s.volume(); ok(Math.abs(V0 - 180000) / 180000 < 0.02, `block volume ${V0.toFixed(0)} vs 180000 (${pct(V0, 180000)})`);

// 1. slot with a 12 mm flat end mill, 5 deep, along X across the whole block at y = 30
let t = { type: 'flat', r: 6, L: 40 };
let t0 = Date.now();
let r = s.cut([-10, 30, 25], [110, 30, 25], up, t, 1);
const slot = 100 * 12 * 5, V1 = s.volume();
ok(Math.abs((V0 - V1) - slot) / slot < 0.05, `slot removed ${(V0 - V1).toFixed(0)} vs ${slot} (${pct(V0 - V1, slot)}) in ${Date.now() - t0} ms, cut points ${r.cut}`);

// 2. drill 10 mm, 118 deg, from above to 20 deep at (20, 15): cylinder 20 deep minus... tip cone volume
t = { type: 'cone', r: 5, L: 60, tan: Math.tan(59 * Math.PI / 180) };
const before = s.volume();
s.cut([20, 15, 40], [20, 15, 10], up, t, 2);
const coneH = 5 / Math.tan(59 * Math.PI / 180);
const hole = Math.PI * 25 * (20 - coneH) + Math.PI * 25 * coneH / 3;
ok(Math.abs((before - s.volume()) - hole) / hole < 0.08, `drill removed ${(before - s.volume()).toFixed(0)} vs ${hole.toFixed(0)} (${pct(before - s.volume(), hole)})`);

// 3. a rapid into the solid is seen as deep cutting
const rr = s.cut([80, 15, 40], [80, 15, 10], up, { type: 'flat', r: 5, L: 60 }, 3);
ok(rr.deep > 50, 'rapid into the material: deep points ' + rr.deep);
// and a move in air is not
const ra = s.cut([80, 15, 60], [10, 15, 60], up, { type: 'flat', r: 5, L: 60 }, 3);
ok(ra.cut === 0, 'move above the stock cuts nothing');

// 4. side milling with the axis along +X (horizontal spindle), 2 mm wall pass on the y=0 face
const before4 = s.volume();
s.cut([10, 2 - 6, 15], [10, 2 - 6, 15], [1, 0, 0], { type: 'flat', r: 6, L: 50 }, 4);     // plunge-in point check (no motion)
s.cut([-5, -4, 20], [-5, -4, 2], [1, 0, 0], { type: 'flat', r: 6, L: 200 }, 4);            // end-mill side: axis X, moving down
ok(before4 > s.volume(), 'horizontal-axis cut removes material');

// 5. surface: every chunk meshes, triangles exist, all edges shared by two triangles (closed surface)
t0 = Date.now(); let tris = 0, verts = 0; const edges = new Map();
const parts = [];
for (const key of s.dirty) { const [a, b, c] = key.split(',').map(Number); const m = s.mesh(a, b, c); if (m) { parts.push(m); tris += m.idx.length / 3; verts += m.pos.length / 3; } }
const ms = Date.now() - t0;
// weld positions across chunks to check closure
const keyOf = (p, i) => p[i * 3].toFixed(4) + ',' + p[i * 3 + 1].toFixed(4) + ',' + p[i * 3 + 2].toFixed(4);
for (const m of parts) for (let i = 0; i < m.idx.length; i += 3) for (let e = 0; e < 3; e++) {
  const A = keyOf(m.pos, m.idx[i + e]), B = keyOf(m.pos, m.idx[i + (e + 1) % 3]), k = A < B ? A + '|' + B : B + '|' + A;
  edges.set(k, (edges.get(k) || 0) + 1);
}
let open = 0, multi = 0; for (const n of edges.values()) { if (n === 1) open++; else if (n > 2) multi++; } console.log('edges used once:', open, ' used 3+ times (non-manifold pinch):', multi);
ok(tris > 1000 && open === 0, `surface ${tris} triangles, ${verts} vertices, ${open} open edges, meshed in ${ms} ms`);
const cutVerts = parts.reduce((n, m) => n + m.tool.filter(x => x).length, 0);
ok(cutVerts > 0, 'cut faces carry the tool number: ' + cutVerts + ' vertices');
// normals point outward on the top face: vertices at z~30 away from cuts should have nz ~ +1
let topOk = 0, topBad = 0; for (const m of parts) for (let i = 0; i < m.pos.length / 3; i++) if (Math.abs(m.pos[i * 3 + 2] - 30) < 0.05 && m.pos[i * 3] > 40 && m.pos[i * 3] < 70 && m.pos[i * 3 + 1] > 45) { if (m.nrm[i * 3 + 2] > 0.9) topOk++; else topBad++; }
ok(topOk > 10 && topBad === 0, `top face normals point up (${topOk} ok, ${topBad} wrong)`);

// 6. timing: 2000 short contour chords with a 1/2" end mill in a 150 x 100 x 40 block at h 0.4
s = new Stock([0, 0, 0], [150, 100, 40], 0.4);
t = profileFromDesc('1/2 FLAT ENDMILL', 12.7, 40);
t0 = Date.now(); let p = [0, 0, 35];
for (let i = 0; i < 2000; i++) { const an = i / 2000 * Math.PI * 2, q = [75 + 60 * Math.cos(an), 50 + 40 * Math.sin(an), 35]; s.cut(p, q, up, t, 5); p = q; }
ok(true, `2000 chords: ${Date.now() - t0} ms  (grid ${s.n.join(' x ')} = ${(s.count / 1e6).toFixed(1)} M points)`);
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);

