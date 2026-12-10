// Cutter comp checks with known answers
const fs = require('fs');
const root = require('path').join(__dirname, '..');
const Fanuc = require(root + '/js/fanuc.js');
const def = JSON.parse(fs.readFileSync(root + '/machine/machine.json', 'utf8'));
const W = [300, 300, 300, 0];
function runProg(text, dRegs) {
  const c = new Fanuc.Control(def, { inch: false, workOffsets: { G54: W }, dRegs });
  c.load([{ name: 't.nc', text }]); const r = c.run(1);
  const pts = r.moves.filter(m => m.k === 'F' || m.k === 'R').map(m => [m.m[0] - W[0], m.m[1] - W[1], m.m[2] - W[2], m.k]);
  return { r, pts };
}
const f = x => x.toFixed(3);
let fails = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };
const near = (p, x, y, tol = 0.02) => Math.abs(p[0] - x) < tol && Math.abs(p[1] - y) < tol;
const has = (pts, x, y) => pts.some(p => near(p, x, y));

// 1. square, G41 outside (climb), D = 5
const sq = `O0001\nG21G90G17G40G54\nG0X-20.Y-20.\nZ5.\nG1Z-1.F500\nG41D1X0Y0\nY100.\nX100.\nY0\nX0\nG40X-20.Y-20.\nG0Z50.\nM30\n`;
let { r, pts } = runProg(sq, { 1: 5 });
console.log('square:', pts.filter(p => p[3] === 'F').map(p => `(${f(p[0])},${f(p[1])})`).join(' '));
ok(has(pts, -5, 0), 'start-up ends on the next block normal (-5,0)');
ok(has(pts, -5, 100) && has(pts, 0, 105), 'outer corner (0,100): A(-5,100) then arc to B(0,105)');
ok(has(pts, 105, 0) && has(pts, 100, -5), 'outer corner (100,0)');
ok(has(pts, 0, -5), 'last block ends on its own normal (0,-5) before G40');
ok(pts.some(p => near(p, -20, -20)), 'G40 move ends on the programmed point');
const maxR = Math.max(...pts.filter(p => p[3] === 'F' && p[2] < 0).map(p => Math.min(Math.abs(p[0] - 50), Math.abs(p[1] - 50))));
const dsq = p => Math.hypot(Math.max(0 - p[0], 0, p[0] - 100), Math.max(0 - p[1], 0, p[1] - 100)); ok(!pts.some((p, i) => i > 1 && i < pts.length - 1 && p[3] === 'F' && dsq(p) < 4.98), 'every compensated point is 5 mm from the square');

// 2. same square G42 = inside (pocket wall), D = 5: corners should be the intersections (5,5) (5,95) (95,95) (95,5)
({ r, pts } = runProg(sq.replace('G41', 'G42'), { 1: 5 }));
console.log('inside :', pts.filter(p => p[3] === 'F').map(p => `(${f(p[0])},${f(p[1])})`).join(' '));
ok(has(pts, 5, 100 - 5) && has(pts, 95, 95) && has(pts, 95, 5), 'inner corners at the intersections');

// 3. full circle R20 at (50,50), G41 with G2 = outside -> radius 25
const circ = `O0001\nG21G90G17G40G54\nG0X10.Y50.\nZ-1.\nG1G41D1X30.Y50.F500\nG2X30.Y50.I20.J0\nG1G40X10.Y50.\nM30\n`;
({ r, pts } = runProg(circ, { 1: 5 }));
const rad = pts.filter(p => p[3] === 'F').slice(1, -1).map(p => Math.hypot(p[0] - 50, p[1] - 50));
console.log('circle radii', f(Math.min(...rad)), '..', f(Math.max(...rad)));
ok(Math.min(...rad) > 24.9 && Math.max(...rad) < 25.1, 'G41 on a CW circle = outside: radius 25');

// 4. inside a hole smaller than the cutter -> interference alarm
const small = `O0001\nG21G90G17G40G54\nG0X50.Y50.\nZ-1.\nG1G41D1X53.Y50.F500\nG3X53.Y50.I-3.J0\nG1G40X50.Y50.\nM30\n`;
({ r, pts } = runProg(small, { 1: 5 }));
ok(r.messages.some(m => m.code === 'PS0041'), 'hole R3 with D5 inside -> PS0041 interference');

// 5. D = 0 -> path exactly as written, note in the messages
({ r, pts } = runProg(sq, { 1: 0 }));
ok(has(pts, 0, 100) && has(pts, 100, 100) && !has(pts, -5, 100), 'D0 = path as written');
ok(r.messages.some(m => /is 0 - the path is cut as written/.test(m.text)), 'D0 note in messages');

// 6. plunge inside comp (Z move between XY blocks) happens at the corner point
const plunge = `O0001\nG21G90G17G40G54\nG0X-20.Y-20.Z5.\nG41D1X0Y0\nG1Z-1.F500\nY100.\nX100.\nG40X120.Y120.\nM30\n`;
({ r, pts } = runProg(plunge, { 1: 5 }));
const zi = pts.findIndex(p => p[2] < -0.5);
ok(zi > 0 && near(pts[zi], -5, 0), 'plunge done at the start-up point (-5,0): ' + (zi > 0 ? f(pts[zi][0]) + ',' + f(pts[zi][1]) : 'none'));

// 7. incremental X-only move while compensated keeps the programmed Y
const inc = `O0001\nG21G90G17G40G54\nG0X-20.Y0Z-1.\nG1G41D1X0F500\nY50.\nG91X50.\nG90Y0\nG40X70.Y-20.\nM30\n`;
({ r, pts } = runProg(inc, { 1: 5 }));
console.log('incr  :', pts.filter(p => p[3] === 'F').map(p => `(${f(p[0])},${f(p[1])})`).join(' '));
ok(has(pts, 45, 55) || has(pts, 50, 55), 'G91 X50 runs along programmed Y50 offset to Y55');
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);


