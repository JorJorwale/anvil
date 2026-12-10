// Fanuc interpreter checks with hand-worked answers (canned cycles, G91, arcs, work offsets, subs, macro, B index).
// Every case runs a tiny program through Fanuc.Control and checks where the tool ends up (and the deepest Z for cycles).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const Fanuc = require(root + '/js/fanuc.js');
const def = JSON.parse(fs.readFileSync(root + '/machine/machine.json', 'utf8'));
const W = [300, 300, 300, 0];   // G54 (mm, machine)
const OFFS = { G54: W, G55: [50, 60, 70, 0], G59: [400, 100, 500, 0], 'G54.1P1': [100, 200, 250, 0] };

let fails = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };
const near = (a, b, tol = 0.005) => Math.abs(a - b) < tol;
const fmt = p => '(' + p.map(x => (+x).toFixed(3)).join(', ') + ')';

function run(body, extraProgs) {
  const text = '%\nO0001\nG21G90G17G40G80G54\n' + body + '\nM30\n' + (extraProgs || '') + '%\n';
  const c = new Fanuc.Control(def, { inch: false, workOffsets: OFFS });
  c.load([{ name: 't.nc', text }]);
  const r = c.run(1);
  const alarms = r.messages.filter(m => m.sev === 'alarm');
  // positions in G54 work coordinates (the base for most cases)
  const w = r.moves.filter(m => m.k === 'F' || m.k === 'R').map(m => [m.m[0] - W[0], m.m[1] - W[1], m.m[2] - W[2]]);
  return { c, r, alarms, w, end: c.pos.slice(), endW: [c.pos[0] - W[0], c.pos[1] - W[1], c.pos[2] - W[2]] };
}
function endAt(res, x, y, z, label) {
  const e = res.endW;
  ok(near(e[0], x) && near(e[1], y) && near(e[2], z), `${label}: ends at ${fmt(e)}, expected ${fmt([x, y, z])}`);
}
function noAlarm(res, label) { ok(!res.alarms.length, `${label}: no alarms` + (res.alarms.length ? ' - ' + res.alarms.map(a => a.code + ' ' + a.text).join(' | ') : '')); }
const minZ = res => Math.min(...res.w.map(p => p[2]));

// ---- 1. G81 in G98: back to the initial level (Z50) after each hole
let r = run('G0X0Y0Z50.\nG98G81X10.Y10.Z-5.R2.F100\nX20.\nG80');
noAlarm(r, 'G81 G98'); endAt(r, 20, 10, 50, 'G81 G98 two holes'); ok(near(minZ(r), -5), 'G81 bottom Z-5: min Z ' + minZ(r).toFixed(3));
ok(r.w.filter(p => near(p[2], -5)).length === 2, 'G81 drilled two holes to Z-5');

// ---- 2. G81 in G99: stays at the R plane (Z2)
r = run('G0X0Y0Z50.\nG99G81X10.Y10.Z-5.R2.F100\nX20.');
noAlarm(r, 'G81 G99'); endAt(r, 20, 10, 2, 'G81 G99 ends at R');
ok(r.w.filter(p => p[2] > 2.01 && (near(p[0], 20))).length === 0, 'G81 G99 never above R at the second hole');

// ---- 3. G83 peck: Q5 to Z-20 from R2, G99 -> bottom -20, ends at R2, at least 4 feed-downs
r = run('G0X0Y0Z50.\nG99G83X10.Y10.Z-20.R2.Q5.F100\nG80');
noAlarm(r, 'G83'); endAt(r, 10, 10, 2, 'G83 G99'); ok(near(minZ(r), -20), 'G83 bottom Z-20: min Z ' + minZ(r).toFixed(3));
{ const feeds = r.r.moves.filter(m => m.k === 'F' && m.m[2] < m.a[2] - 1e-6).length; ok(feeds >= 4, 'G83 Q5 over 22 mm = ' + feeds + ' feed-downs (>= 4 pecks)'); }
// G83 G98 back to initial
r = run('G0X0Y0Z30.\nG98G83X10.Y10.Z-20.R2.Q5.F100\nG80');
endAt(r, 10, 10, 30, 'G83 G98 ends at initial Z30');

// ---- 4. G84 tap: G98 back to initial, bottom Z-10
r = run('S500M3\nG0X0Y0Z50.\nG98G84X15.Y5.Z-10.R5.F625\nG80');
noAlarm(r, 'G84'); endAt(r, 15, 5, 50, 'G84 G98'); ok(near(minZ(r), -10), 'G84 bottom Z-10: min Z ' + minZ(r).toFixed(3));
r = run('S500M3\nG0X0Y0Z50.\nG99G84X15.Y5.Z-10.R5.F625\nG80');
endAt(r, 15, 5, 5, 'G84 G99 ends at R5');

// ---- 5. G91 cycle: R is from the initial level, Z from R  (Z50, R-48 -> R=2, Z-7 -> bottom -5)
r = run('G0X0Y0Z50.\nG91G99G81X10.R-48.Z-7.F100\nX10.\nG80G90');
noAlarm(r, 'G91 G81'); endAt(r, 20, 0, 2, 'G91 G81 two holes 10 apart'); ok(near(minZ(r), -5), 'G91 G81 bottom Z-5: min Z ' + minZ(r).toFixed(3));

// ---- 6. G91 incremental moves
r = run('G0X0Y0Z50.\nG91G1X10.Y-5.F100\nX10.\nZ-20.\nG90');
noAlarm(r, 'G91'); endAt(r, 20, -5, 30, 'G91 moves');
r = run('G0X0Y0Z50.\nG91G0X5.\nG90X1.\nG91X1.');
endAt(r, 2, 0, 50, 'G90/G91 switching');

// ---- 7. arcs: G2 with R, G2 with I/J, G3 full circle
r = run('G0X0Y0Z0\nG1Z-1.F200\nG2X20.Y0R10.\nG2X0Y0I-10.J0');
noAlarm(r, 'arcs'); endAt(r, 0, 0, -1, 'G2 R10 then G2 I-10 back');
{ const ys = r.w.filter(p => p[2] < -0.5).map(p => p[1]); ok(near(Math.max(...ys), 10, 0.02), 'G2 R10 (0,0)->(20,0) goes over the top, max Y ' + Math.max(...ys).toFixed(3));
  ok(near(Math.min(...ys), -10, 0.02), 'G2 I-10 (20,0)->(0,0) goes under, min Y ' + Math.min(...ys).toFixed(3)); }
r = run('G0X0Y0Z0\nG1Z-1.F200\nG3X0Y0I10.J0');
{ const xs = r.w.filter(p => p[2] < -0.5).map(p => p[0]), ys = r.w.filter(p => p[2] < -0.5).map(p => p[1]);
  endAt(r, 0, 0, -1, 'G3 full circle I10');
  ok(near(Math.max(...xs), 20, 0.02) && near(Math.min(...ys), -10, 0.02) && near(Math.max(...ys), 10, 0.02), 'G3 full circle reaches X20, Y+-10'); }
// G2 (0,0)->(10,10): R+10 = short 90 deg arc about (10,0), stays inside X0..10 Y0..10;
// R-10 = long 270 deg arc about (0,10), passes (-10,10) and (0,20)
r = run('G0X0Y0Z0\nG1Z-1.F200\nG2X10.Y10.R10.');
{ const c = r.w.filter(p => p[2] < -0.5); endAt(r, 10, 10, -1, 'G2 R10 (short way)');
  ok(Math.min(...c.map(p => p[0])) > -0.01 && Math.max(...c.map(p => p[1])) < 10.01, 'G2 R10 short arc stays in the X0..10 Y0..10 box'); }
r = run('G0X0Y0Z0\nG1Z-1.F200\nG2X10.Y10.R-10.');
{ const c = r.w.filter(p => p[2] < -0.5), mnx = Math.min(...c.map(p => p[0])), mxy = Math.max(...c.map(p => p[1]));
  endAt(r, 10, 10, -1, 'G2 R-10 (long way)');
  ok(near(mnx, -10, 0.05) && near(mxy, 20, 0.05), `G2 R-10 goes the long way round: min X ${mnx.toFixed(3)} (expect -10), max Y ${mxy.toFixed(3)} (expect 20)`); }

// ---- 8. work offsets
r = run('G55G0X0Y0Z0');
ok(near(r.end[0], 50) && near(r.end[1], 60) && near(r.end[2], 70), 'G55 X0Y0Z0 -> machine (50,60,70): ' + fmt(r.end));
r = run('G59G0X10.Y20.Z30.');
ok(near(r.end[0], 410) && near(r.end[1], 120) && near(r.end[2], 530), 'G59 X10Y20Z30 -> machine (410,120,530): ' + fmt(r.end));
r = run('G54.1P1G0X10.Y10.Z10.');
noAlarm(r, 'G54.1 P1');
ok(near(r.end[0], 110) && near(r.end[1], 210) && near(r.end[2], 260), 'G54.1 P1 X10Y10Z10 -> machine (110,210,260): ' + fmt(r.end));
r = run('G54.1P1G0X0Y0Z0\nG54X0Y0Z0');
ok(near(r.end[0], 300) && near(r.end[1], 300) && near(r.end[2], 300), 'back to G54 after G54.1: ' + fmt(r.end));
// G10 L2 P2 sets G55 from the program
r = run('G10L2P2X11.Y22.Z33.\nG55G0X0Y0Z0');
ok(near(r.end[0], 11) && near(r.end[1], 22) && near(r.end[2], 33), 'G10 L2 P2 then G55 X0Y0Z0 -> (11,22,33): ' + fmt(r.end));

// ---- 9. sub-programs M98 / M99
const SUB = 'O1000\nG91G1X5.F100\nG90\nM99\n';
r = run('G0X0Y0Z50.\nM98P1000L3', SUB);
noAlarm(r, 'M98 L3'); endAt(r, 15, 0, 50, 'M98 P1000 L3 (3 x X+5)');
r = run('G0X0Y0Z50.\nM98P31000', SUB);
endAt(r, 15, 0, 50, 'M98 P31000 (repeat count in P)');
r = run('G0X0Y0Z50.\nM98P1000\nM98P1000\nG0Y7.', SUB);
endAt(r, 10, 7, 50, 'two M98 calls then return to main');
// nested: O2000 calls O1000 twice
r = run('G0X0Y0Z50.\nM98P2000', SUB + 'O2000\nM98P1000L2\nG91G0Y1.\nG90\nM99\n');
endAt(r, 10, 1, 50, 'nested sub O2000 -> O1000 L2');

// ---- 10. macro: variables, expression, IF/GOTO loop
r = run('#100=3\n#101=[2*5+1]\nG0X0Y0Z50.\nN10G91G1X10.F100\n#100=#100-1\nIF[#100GT0]GOTO10\nG90\nG0Y#101');
noAlarm(r, 'macro'); endAt(r, 30, 11, 50, 'macro IF/GOTO loop 3x X10, Y = [2*5+1]');
r = run('#1=0\nG0X0Y0Z50.\nWHILE[#1LT4]DO1\n#1=#1+1\nEND1\nG0X#1');
endAt(r, 4, 0, 50, 'WHILE loop counts to 4');
// G65 argument A -> #1 local
r = run('G0X0Y0Z50.\nG65P3000A7.5', 'O3000\nG0X#1\nM99\n');
endAt(r, 7.5, 0, 50, 'G65 P3000 A7.5 -> #1');

// ---- 11. B indexing (roll-over, shortest way in G90, plain add in G91)
r = run('G0B90.\nB270.');
ok(near(r.end[3], 270), 'B90 then B270: machine B ' + r.end[3]);
r = run('G0B270.\nB0');
{ const bm = r.r.moves.filter(m => m.k === 'R' && Math.abs(m.m[3] - m.a[3]) > 1e-6).map(m => m.m[3] - m.a[3]);
  ok(bm.length === 2 && near(bm[0], -90) && near(bm[1], 90) && near(((r.end[3] % 360) + 360) % 360, 0),
    'B270 from B0 turns -90, then B0 turns +90 (shortest way each time): B moves ' + bm.join(', ') + ', machine B ' + r.end[3]); }
r = run('G0B0\nG91B-45.\nG90');
ok(near(((r.end[3] % 360) + 360) % 360, 315), 'G91 B-45 from 0 -> 315: machine B ' + r.end[3]);
r = run('G0B10.\nB350.');
ok(near(r.end[3], -10), 'B10 then B350 goes -20 (shortest way): machine B ' + r.end[3]);

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
