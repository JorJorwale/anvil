/**
 * Op 1 / op 2 for the NHP 5000 simulator.
 *
 * A job often makes a part in two set-ups on the same tombstone: op 1 cuts the top side out of raw stock, op 2 holds
 * the op 1 part turned over and finishes the back.  On a pallet that runs every cycle, the op 2 parts are the op 1 parts
 * of the cycle before.  The program says which is which only in comments, so here it is found from the geometry:
 *
 *   - every work-offset set (offset + its values) collects the round features it cuts square to its own face: drill
 *     cycles, and full circles / helices (bores, counterbores, chamfer and deburr circles around holes)
 *   - a set whose features all land on features of another set, through a rigid move (op 2 on the same side) or a
 *     mirrored one (op 2 = part turned over), is op 2 of that set
 *   - the thickness of the finished part comes from how deep op 1 and op 2 cut the outline, capped by how deep op 1
 *     bored the holes that op 2 sees from the other side (they must go through)
 *
 * Coordinates are mm in each offset's program frame.  Transform maps op 2 (x, y) to op 1 (x, y):
 *   p1 = R(th) * diag(1, m ? -1 : 1) * p2 + t;    turned over (m): z1 = -T - z2,  same side: z1 = z2.
 *
 * Plain JS, works in the browser (window.NHPOps) and in node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NHPOps = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TOL = 0.05, BIG_TOOL = 30;           // mm: hole centre match;  tools over this diameter are face mills
  const CONE = /SPOT|CENTER|CENTRE|CHAMF|CSINK|COUNTERSINK|DEBURR/i;    // pointed tools: their depth is not a full-size depth

  /** B of a move relative to the offset's own B, -180..180 */
  const relB = mv => { let d = ((mv.m[3] - mv.wv[3]) % 360 + 360) % 360; return d > 180 ? d - 360 : d; };
  const keyOf = mv => mv.wo + '|' + mv.wv.map(x => x.toFixed(3)).join(',') + '|' + (mv.pal || 1);

  /**
   * moves: the interpreter's moves;  tool(t) -> { dia, length } (mm);  H(h) -> tool length register (mm).
   * Returns Map key -> set { key, wo, wv, pal, file, n, feats: [{x, y, tools:Set, zFull}], side: [{x, y, z, t, r}], faceTop }
   */
  function collect(moves, tool, H) {
    const sets = new Map(), arcs = new Map();
    for (const mv of moves) {
      if (mv.k !== 'F' || !mv.a || !mv.wv || !mv.t) continue;
      if (Math.abs(relB(mv)) > 0.5) continue;                 // cut on another face: not this set's own geometry
      const key = keyOf(mv); let s = sets.get(key);
      if (!s) sets.set(key, s = { key, wo: mv.wo, wv: mv.wv, pal: mv.pal || 1, file: mv.file, n: 0, raw: [], side: [], faceTop: null, faceAny: false });
      s.n++;
      const x = tool(mv.t); if (!x) continue;
      const r = x.dia / 2, z = mv.m[2] - mv.wv[2] - (H(mv.h) || 0);           // tool tip, program Z
      const px = mv.m[0] - mv.wv[0], py = mv.m[1] - mv.wv[1], cone = CONE.test(x.desc || '');
      if (x.dia > BIG_TOOL) { s.faceAny = true; s.faceTop = s.faceTop == null ? z : Math.max(s.faceTop, z); continue; }
      if (mv.cyc) {                                            // drill / bore / tap cycle: full diameter down to the point
        const pt = /drill/i.test(x.desc || '') && !cone ? r / Math.tan(59 * Math.PI / 180) : 0;
        s.raw.push({ x: px, y: py, t: mv.t, zFull: cone ? null : z + pt, kind: 'drill' }); continue;
      }
      const a = mv.arc;
      if (a && typeof a === 'object' && a.pl === 17) {
        let f = arcs.get(a);
        // a circle the tool covers the centre of is a bore (it makes the hole); a wider one goes round a hole or a boss
        if (!f) { f = { x: a.c[0] - mv.wv[0], y: a.c[1] - mv.wv[1], t: mv.t, sw: Math.abs(a.sw), zMin: Infinity, r: a.r, bore: !cone && a.r < r }; arcs.set(a, f); s.raw.push(f); }
        f.zMin = Math.min(f.zMin, z);
        s.side.push({ x: px, y: py, z, t: mv.t, r, cone, f });      // dropped again below if the arc is part of a hole circle
        continue;
      }
      s.side.push({ x: px, y: py, z, t: mv.t, r, cone });
    }
    // circles: an arc's chords all point to one info object; sum whole arcs about the same centre
    for (const s of sets.values()) {
      const circ = new Map(), feats = [];
      for (const f of s.raw) {
        if (f.kind === 'drill') { feats.push({ x: f.x, y: f.y, tools: new Set([f.t]), zFull: f.zFull }); continue; }
        const k = Math.round(f.x / 0.02) + ',' + Math.round(f.y / 0.02) + ',' + f.t;
        let c = circ.get(k); if (!c) circ.set(k, c = { x: f.x, y: f.y, t: f.t, sw: 0, zMin: Infinity, r: 0, bore: true });
        c.sw += f.sw; c.zMin = Math.min(c.zMin, f.zMin); c.r = Math.max(c.r, f.r); c.bore = c.bore && f.bore; f.c = c;
      }
      for (const c of circ.values()) if (c.sw > 1.9 * Math.PI && c.r < 40) { c.full = true; feats.push({ x: c.x, y: c.y, tools: new Set([c.t]), zFull: c.bore ? c.zMin : null }); }
      s.side = s.side.filter(p => !(p.f && p.f.c && p.f.c.full)).map(p => ({ x: p.x, y: p.y, z: p.z, t: p.t, r: p.r, cone: p.cone }));
      // merge features at the same centre.  zFull: how deep the hole is full size = the shallowest of the tools that make it
      const merged = [], shallower = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);
      for (const f of feats) {
        const g = merged.find(q => Math.hypot(q.x - f.x, q.y - f.y) < TOL);
        if (g) { f.tools.forEach(t => g.tools.add(t)); g.zFull = shallower(g.zFull, f.zFull); } else merged.push({ x: f.x, y: f.y, tools: new Set(f.tools), zFull: f.zFull });
      }
      s.feats = merged; delete s.raw;
      // thin the outline points (one per 1 mm cell and tool)
      const seen = new Set(); s.side = s.side.filter(p => { const k = Math.round(p.x) + ',' + Math.round(p.y) + ',' + Math.round(p.z * 2) + ',' + p.t; if (seen.has(k)) return false; seen.add(k); return true; });
    }
    return sets;
  }
  const apply = (c, x, y) => { const yy = c.m ? -y : y; return [c.cs * x - c.sn * yy + c.tx, c.sn * x + c.cs * yy + c.ty]; };
  const inverse = (c, x, y) => { const dx = x - c.tx, dy = y - c.ty, u = c.cs * dx + c.sn * dy, v = -c.sn * dx + c.cs * dy; return [u, c.m ? -v : v]; };

  /** Ways op 2 set B can sit on op 1 set A: transforms that put every round feature of B on one of A. */
  function candidates(A, B) {
    const P = A.feats, Q = B.feats, out = [];
    if (Q.length < 2 || P.length < Q.length) return out;
    for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) {
      const b1 = Q[i], b2 = Q[j], d = Math.hypot(b2.x - b1.x, b2.y - b1.y); if (d < 5) continue;
      for (let p = 0; p < P.length; p++) for (let q = 0; q < P.length; q++) {
        if (p === q) continue;
        const a1 = P[p], a2 = P[q]; if (Math.abs(Math.hypot(a2.x - a1.x, a2.y - a1.y) - d) > TOL) continue;
        for (const m of [true, false]) {
          const y1 = m ? -b1.y : b1.y, y2 = m ? -b2.y : b2.y;
          const th = Math.atan2(a2.y - a1.y, a2.x - a1.x) - Math.atan2(y2 - y1, b2.x - b1.x);
          const cs = Math.cos(th), sn = Math.sin(th);
          const c = { m, th, cs, sn, tx: a1.x - (cs * b1.x - sn * y1), ty: a1.y - (sn * b1.x + cs * y1) };
          let err = 0, ok = true; const hit = [];
          for (const f of Q) {
            const [x, y] = apply(c, f.x, f.y); let best = Infinity, bi = -1;
            P.forEach((g, gi) => { const e = Math.hypot(g.x - x, g.y - y); if (e < best) { best = e; bi = gi; } });
            if (best > TOL) { ok = false; break; } err = Math.max(err, best); hit.push(bi);
          }
          if (!ok) continue;
          if (out.some(o => o.m === m && Math.abs(Math.atan2(Math.sin(o.th - th), Math.cos(o.th - th))) < 1e-3 && Math.hypot(o.tx - c.tx, o.ty - c.ty) < TOL)) continue;
          c.err = err; c.hit = hit; out.push(c);
        }
      }
    }
    return out;
  }

  /**
   * Part thickness for a turned-over op 2: depth op 1 cut the outline near this part + depth op 2 cut its outline,
   * no deeper than op 1 bored the holes op 2 sees.  Returns { T, d1, d2, holes, allow } (mm), allow = what op 2 faces off.
   */
  /**
   * How well a way fits, and the depth op 1 cut where op 2 runs its outline.  airDepth(x, y) = how far down from the top
   * op 1 left air at that point of op 1 (mm, 0 = material at the top).  Op 2's outline cutters run just outside the part,
   * which op 1 has already cut away, so the right way puts them over air; a wrong way puts them over the part.
   */
  function fit(B, c, airDepth) {
    const depths = [];
    for (const p of B.side) { const [x, y] = apply(c, p.x, p.y); depths.push(airDepth(x, y)); }
    if (!depths.length) return { score: 0, d1: 0 };
    const deep = depths.filter(d => d > 1);
    // the outline depth: the most common depth among the points that are over air
    const bins = new Map(); for (const d of deep) { const k = Math.round(d / 0.2); bins.set(k, (bins.get(k) || 0) + 1); }
    let best = 0, d1 = 0; for (const [k, n] of bins) if (n > best || (n === best && k * 0.2 > d1)) { best = n; d1 = k * 0.2; }
    return { score: deep.length / depths.length, d1 };
  }
  function thickness(A, B, c, d1) {
    let z2 = 0; for (const p of B.side) if (!p.cone && p.z < z2) z2 = p.z;
    let holes = Infinity; for (const i of c.hit) if (A.feats[i].zFull != null) holes = Math.min(holes, -A.feats[i].zFull);
    const d2 = -z2;
    let T = d1 + d2; if (holes > 0.5 && holes < T) T = holes;
    const allow = B.faceAny ? Math.max(0.25, (B.faceTop || 0) + 0.25) : 0.5;
    return { T, d1, d2, holes: isFinite(holes) ? holes : null, allow };
  }

  /**
   * All op 1 -> op 2 pairs among the sets: { op1: key, op2: key, cands: [...] }.  A set is op 2 of the set whose
   * features it lands on; op 1 is the set that has more round features (it made the holes).
   */
  function pairs(sets) {
    const list = [...sets.values()].filter(s => s.n >= 10 && s.feats.length >= 2), out = [];
    for (const B of list) {
      let best = null;
      for (const A of list) {
        if (A === B || A.pal !== B.pal || A.feats.length <= B.feats.length && !(A.feats.length === B.feats.length && A.n > B.n)) continue;
        const c = candidates(A, B); if (!c.length) continue;
        if (!best || A.feats.length > best.A.feats.length) best = { A, c };
      }
      if (best) out.push({ op1: best.A.key, op2: B.key, cands: best.c });
    }
    // a set that is op 2 of something is not op 1 of anything
    const op2 = new Set(out.map(p => p.op2));
    return out.filter(p => !op2.has(p.op1));
  }

  /** air depth function on a cut op 1 stock (its frame = op 1 program coordinates) */
  function airDepthOn(st, top) {
    // depth below Z0 (program top of the part) down to the first material
    const h = st.h, bottom = st.min[2] - h;
    return (x, y) => { let z = top; while (z > bottom && st.sample(x, y, z) < 0) z -= h / 4; return Math.max(0, -z); };
  }

  /**
   * The op 2 starting material: the piece of the cut op 1 stock that op 2 holds, turned over (or not) into op 2's frame.
   * st1: op 1 Stock after the whole op 1;  c: the way (from candidates);  A: op 1 set (for the hole positions);
   * T: finished thickness;  bottom: op 1 stock bottom (program Z, negative).
   * The piece is the island of material, in a slice just above the bottom of op 1's outline cut, that surrounds op 2's
   * holes; when op 1 left it joined to the rest (tabs, or no outline cut) the whole width under op 2's cuts is taken.
   */
  function op2Material(st1, c, A, B, T, d1, bottom) {
    const h = st1.h, zs = -d1 + 1.5 * h, isl = st1.islands(zs), [n0, n1] = st1.n, o = st1.o;
    const cellOf = (x, y) => { const i = Math.round((x - o[0]) / h), j = Math.round((y - o[1]) / h); return i < 0 || j < 0 || i >= n0 || j >= n1 ? -1 : i + j * n0; };
    // the island around the holes op 2 sees: most common label on rings around them
    const votes = new Map();
    for (const hi of c.hit) {
      const f = A.feats[hi];
      for (let rr = 2; rr <= 16; rr += 1) for (let a = 0; a < 16; a++) {
        const q = cellOf(f.x + rr * Math.cos(a * Math.PI / 8), f.y + rr * Math.sin(a * Math.PI / 8)); if (q < 0) continue;
        const L = isl.lab[q]; if (L) votes.set(L, (votes.get(L) || 0) + 1);
      }
    }
    let L = 0, nv = 0; for (const [k, n] of votes) if (n > nv) { nv = n; L = k; }
    let total = 0; for (let k = 1; k < isl.size.length; k++) total += isl.size[k];
    // op 2's own reach, mapped into op 1: the fallback mask, and a check that the island is one part, not the whole plate
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    for (const p of B.side.concat(B.feats)) { const [x, y] = apply(c, p.x, p.y); bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
    let inBox = 0, all = 0;
    if (L) for (let s = 0; s < isl.lab.length; s++) if (isl.lab[s] === L) { all++; const x = o[0] + (s % n0) * h, y = o[1] + ((s / n0) | 0) * h; if (x >= bx0 - 2 && x <= bx1 + 2 && y >= by0 - 2 && y <= by1 + 2) inBox++; }
    const island = L && all > 0 && inBox / all > 0.9;
    const mask = island ? (x, y) => { const q = cellOf(x, y); return q >= 0 && isl.lab[q] === L; }
      : (x, y) => x >= bx0 && x <= bx1 && y >= by0 && y <= by1;
    // extents in op 2's frame
    let lo = [1e9, 1e9], hi = [-1e9, -1e9];
    const take = (x1, y1) => { const [x, y] = inverse(c, x1, y1); lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); };
    if (island) { for (let s = 0; s < isl.lab.length; s++) if (isl.lab[s] === L) take(o[0] + (s % n0) * h, o[1] + ((s / n0) | 0) * h); }
    else { take(bx0, by0); take(bx1, by0); take(bx0, by1); take(bx1, by1); }
    const top1 = st1.max[2];
    const z2 = z1 => c.m ? -T - z1 : z1, z1of = z => c.m ? -T - z : z;
    const zlo = Math.min(z2(top1), z2(bottom)), zhi = Math.max(z2(top1), z2(bottom));
    const fn = (x, y, z) => {
      const [x1, y1] = apply(c, x, y); if (!mask(x1, y1)) return -10 * h;
      const zz = z1of(z); return Math.min(st1.sample(x1, y1, zz), zz - bottom);
    };
    const toolFn = (x, y, z) => { const [x1, y1] = apply(c, x, y); return st1.toolAt(x1, y1, z1of(z)); };
    return { fn, toolFn, lo: [lo[0] - h, lo[1] - h, zlo], hi: [hi[0] + h, hi[1] + h, zhi], island, share: total ? all / total : 0 };
  }

  return { collect, candidates, fit, thickness, pairs, airDepthOn, op2Material, apply, inverse, relB, keyOf, BIG_TOOL };
});
