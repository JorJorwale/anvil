// Holder / shank against stock (Stock.holderHit): a normal cut is not flagged, a cut deeper than the stick-out is.
// Run: node "tests/test_holder.js"
const path = require('path');
const { Stock } = require(path.join(__dirname, '..', 'js', 'stock.js'));
let fails = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };

const h = 0.5, up = [0, 0, 1];
const segs = L => [{ s0: L, s1: L + 15, r: 6 }, { s0: L + 15, s1: 100, r: 25 }];   // 12 mm shank, then a 50 mm holder

// 1. 12 mm end mill, 40 mm cutting length, slot 5 deep across the block: holder far above -> clear
let s = new Stock([0, 0, 0], [100, 60, 30], h), t = { type: 'flat', r: 6, L: 40 };
let p0 = [-10, 30, 25], p1 = [110, 30, 25];
s.cut(p0, p1, up, t, 1);
let t0 = Date.now(), d = s.holderHit(p0, p1, up, segs(40));
ok(d === 0, `slot 5 deep, 40 stick-out: no holder hit (${d.toFixed(2)} mm, ${Date.now() - t0} ms)`);

// 2. same tool, full-depth side cut 25 deep in a corner: holder face at 40 above the tip stays above the top (z 30) -> clear
p0 = [-10, -2, 5]; p1 = [110, -2, 5];
s.cut(p0, p1, up, t, 1);
d = s.holderHit(p0, p1, up, segs(40));
ok(d === 0, `side cut 25 deep, 40 stick-out: no holder hit (${d.toFixed(2)})`);

// 3. short tool: 10 mm cutting length, 5 mm of shank, plunged 20 deep -> holder goes 5 mm into the top
s = new Stock([0, 0, 0], [100, 60, 30], h); t = { type: 'flat', r: 6, L: 10 };
p0 = [50, 30, 40]; p1 = [50, 30, 10];
s.cut(p0, p1, up, t, 1);
d = s.holderHit(p0, p1, up, [{ s0: 10, s1: 15, r: 6 }, { s0: 15, s1: 100, r: 25 }]);
ok(d > 1, `plunge 20 deep with 10 stick-out: holder hit, ${d.toFixed(2)} mm in`);
// shank alone (12 mm, same as the cut hole) must not be flagged: only the holder span
d = s.holderHit(p0, p1, up, [{ s0: 10, s1: 25, r: 6 }]);
ok(d === 0, `shank the size of the hole it is in: no hit (${d.toFixed(2)})`);
d = s.holderHit(p0, p1, up, [{ s0: 25, s1: 100, r: 25 }]);
ok(d === 0, `holder starting at 25 above the tip (top of the block at 20 above): clear (${d.toFixed(2)})`);
d = s.holderHit(p0, p1, up, [{ s0: 15, s1: 100, r: 25 }]);
ok(d > 1, `holder starting 15 above the tip (5 below the top): hit (${d.toFixed(2)})`);

// 4. sideways axis (horizontal spindle, tool along -Y into the face y = 0): rapid along X with the holder in the block
s = new Stock([0, 0, 0], [100, 60, 30], h); t = { type: 'flat', r: 6, L: 20 };
const ax = [0, -1, 0];                 // tip -> spindle points away from the block (block at y >= 0, tool comes from -y)
p0 = [-30, 30, 15]; p1 = [130, 30, 15]; // tip 30 into the block, 20 cutting length -> holder 10 into material
s.cut(p0, p1, ax, t, 1);
d = s.holderHit(p0, p1, ax, [{ s0: 20, s1: 100, r: 25 }]);
ok(d > 1, `horizontal tool 30 in with 20 stick-out: holder hit (${d.toFixed(2)})`);

// 5. far away: the box test returns at once
t0 = Date.now(); for (let k = 0; k < 10000; k++) s.holderHit([500, 500, 500], [600, 500, 500], up, segs(40));
ok(Date.now() - t0 < 200, `10000 far-away checks in ${Date.now() - t0} ms`);

console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
