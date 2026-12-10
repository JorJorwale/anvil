// Op 1 / op 2 detection on the sample job, plus building the op 2 stock from the op 1 result (work coords, B = offset B only)
const fs = require('fs'), path = require('path');
const root = require('path').join(__dirname, '..');
const Fanuc = require(root + '/js/fanuc.js'), Ops = require(root + '/js/ops.js'), { Stock, profileFromDesc } = require(root + '/js/stock.js');
const def = JSON.parse(fs.readFileSync(root + '/machine/machine.json', 'utf8'));
const dir = root + '/samples/pallet one';
const files = fs.readdirSync(dir).filter(f => /\.nc$/i.test(f)).map(f => ({ name: f, text: fs.readFileSync(path.join(dir, f), 'latin1') }));
const desc = {}; for (const f of files) for (const l of f.text.split(/\r?\n/)) { const m = /\(\s*T(\d+)\s+([^)]*?)\s*\)/.exec(l); if (m && !desc[m[1]]) desc[m[1]] = m[2]; }
const dia = { 1: 2, 2: 17 / 32, 3: 11 / 16, 4: 7 / 16, 5: .625, 6: .625, 7: .625, 8: .375, 9: .375, 10: .5, 11: 15 / 32, 12: 25 / 64, 13: 5 / 16, 14: .5, 15: .25, 16: 3 / 16, 17: .25, 18: .182, 19: 5 / 32, 20: 5 / 25.4 };
const IN = 25.4, tools = {}; for (const t in dia) tools[t] = { length: 150, dia: dia[t] * IN, d: 0, desc: desc[t] || '' };
const c = new Fanuc.Control(def, { inch: true, tools }); c.load(files); const r = c.run(1);
const t0 = Date.now(); let fails = 0;
const sets = Ops.collect(r.moves, t => tools[t], h => r.H[h] || 0);
console.log('collect', Date.now() - t0, 'ms');
const name = k => { const s = sets.get(k); return files[s.file].name.replace('.NC', '') + ' ' + c.woName(s.wo); };
const pairs = Ops.pairs(sets);
for (const p of pairs) console.log(`${name(p.op2)}  is op 2 of  ${name(p.op1)}: ${p.cands.length} ways`);
for (const op1 of new Set(pairs.map(p => p.op1))) {
  const A = sets.get(op1); let lo = [1e9, 1e9], hi = [-1e9, -1e9], zmin = 0;
  for (const p of A.side) { lo[0] = Math.min(lo[0], p.x); lo[1] = Math.min(lo[1], p.y); hi[0] = Math.max(hi[0], p.x); hi[1] = Math.max(hi[1], p.y); zmin = Math.min(zmin, p.z); }
  const st = new Stock([lo[0], lo[1], zmin - 6.35], [hi[0], hi[1], 0.5], 0.5);
  let t1 = Date.now();
  for (const mv of r.moves) {
    if ((mv.k !== 'F' && mv.k !== 'R') || !mv.a || !mv.wv || Ops.keyOf(mv) !== op1 || Math.abs(Ops.relB(mv)) > 0.5) continue;
    const x = tools[mv.t]; if (!x) continue; const H = r.H[mv.h] || 0;
    st.cut([mv.a[0] - mv.wv[0], mv.a[1] - mv.wv[1], mv.a[2] - mv.wv[2] - H], [mv.m[0] - mv.wv[0], mv.m[1] - mv.wv[1], mv.m[2] - mv.wv[2] - H], [0, 0, 1], profileFromDesc(x.desc, x.dia, 40), +mv.t);
  }
  console.log(`\n${name(op1)} op 1 cut in ${Date.now() - t1} ms, block ${st.n.join('x')}`);
  const air = Ops.airDepthOn(st, 0.5), used = new Set();
  for (const p of pairs.filter(q => q.op1 === op1)) {
    const B = sets.get(p.op2);
    for (const k of p.cands) { const f = Ops.fit(B, k, air); k.score = f.score; k.d1 = f.d1;
      console.log(`   ${name(p.op2)} ${k.m ? 'turned over' : 'same side  '} holes ${k.hit}: ${(100 * f.score).toFixed(1)} % of op 2 cuts over op 1 air, outline depth ${(f.d1 / IN).toFixed(3)}`); }
    const order = p.cands.slice().sort((a, b) => (b.score - a.score) || (b.m - a.m));
    const best = order.find(k => !used.has(k.hit.slice().sort().join())) || order[0]; used.add(best.hit.slice().sort().join());
    const th = Ops.thickness(A, B, best, best.d1), bottom = -(th.T + th.allow);
    console.log(`   => ${name(p.op2)}: ${best.m ? 'turned over' : 'same side'}, holes ${best.hit}, T ${(th.T / IN).toFixed(4)} (op1 outline ${(th.d1 / IN).toFixed(3)} + op2 outline ${(th.d2 / IN).toFixed(3)}, holes bored ${th.holes ? (th.holes / IN).toFixed(3) : '-'}), op 2 faces off ${(th.allow / IN).toFixed(3)}`);
    t1 = Date.now();
    const m2 = Ops.op2Material(st, best, A, B, th.T, best.d1, bottom);
    const s2 = new Stock(m2.lo, m2.hi, 0.5); s2.setInitial(m2.fn, m2.toolFn);
    console.log(`      op 2 stock ${m2.island ? 'island' : 'box (no island)'} share ${(100 * m2.share).toFixed(0)} %, size ${((m2.hi[0] - m2.lo[0]) / IN).toFixed(3)} x ${((m2.hi[1] - m2.lo[1]) / IN).toFixed(3)} x ${((m2.hi[2] - m2.lo[2]) / IN).toFixed(3)}, Z ${(m2.lo[2] / IN).toFixed(3)}..${(m2.hi[2] / IN).toFixed(3)}, volume ${(s2.volume() / IN ** 3).toFixed(3)} in3, built ${Date.now() - t1} ms`);
    // op 2 hole features should be air in the op 2 start material (holes come from op 1)
    const holeAir = B.feats.map(f => s2.sample(f.x, f.y, -0.5 * th.T)).map(v => v < 0 ? 'air' : 'MATERIAL').join(' ');
    console.log(`      op 2 hole centres at mid thickness: ${holeAir}`);
    if (/MATERIAL/.test(holeAir)) { fails++; console.log(`FAIL ${name(p.op2)}: an op 2 hole centre is in material in the op 2 start stock`); }
  }
}
// pass/fail (added in tests\ copy): the sample job must give at least one op1/op2 pair, and op 2 holes must be air
if (!pairs.length) { fails++; console.log('FAIL no op 1 / op 2 pair found in the sample job'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
