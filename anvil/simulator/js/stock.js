/**
 * Material removal for the NHP 5000 simulator.
 *
 * A stock block is a grid of samples of a distance field: positive inside material, negative in air, stored as
 * Int8 (SCALE units per grid step, so the field is exact to about 4 grid steps either side of the surface and clamped
 * beyond).  Cutting a move takes the minimum of the field and minus the inside-distance of the tool's swept shape, which is
 * boolean subtraction, and the surface is drawn with surface nets on the zero level, so walls are smooth between samples
 * instead of stair-stepped.
 *
 * Tool shapes (radius as a function of the distance s from the tip along the tool axis):
 *   flat (end mill, face mill, tap), cone (drill 118, spot drill / chamfer mill 90), ball, lollipop (sphere on a neck).
 * A move sweeps the tool from tip p0 to tip p1 with the shank along unit vector a (tip -> spindle).  The sweep is exact
 * for moves square to the tool axis and for plunges along it; ramps and helices are cut in steps of half a grid step
 * along the axis.
 *
 * Works in the browser (window.NHPStock) and in node (module.exports).  No three.js in here.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NHPStock = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SCALE = 32, CLAMP = 127, CH = 32, PAD = 2;

  /** profile: { type: 'flat'|'cone'|'ball'|'lollipop', r, L (cutting length), tan (cone: tan of half the point angle) } */
  function radiusAt(t, s) {
    if (s < 0) s = 0;
    switch (t.type) {
      case 'cone': return Math.min(t.r, s * t.tan);
      case 'ball': return s < t.r ? Math.sqrt(Math.max(0, t.r * t.r - (t.r - s) * (t.r - s))) : t.r;
      case 'lollipop': {
        const r = t.r, neck = t.neck || 0.45 * r;
        if (s <= r) return Math.sqrt(Math.max(0, r * r - (r - s) * (r - s)));
        if (s < 2 * r) return Math.max(neck, Math.sqrt(Math.max(0, r * r - (s - r) * (s - r))));
        return neck;
      }
      default: return t.r;
    }
  }

  class Stock {
    /** min, max: corners of the block (mm, the block's own frame);  h: grid step (mm) */
    constructor(min, max, h) {
      this.min = min.slice(); this.max = max.slice(); this.h = h;
      this.o = [0, 1, 2].map(i => min[i] - PAD * h);
      this.n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / h) + 2 * PAD + 1);
      this.sx = 1; this.sy = this.n[0]; this.sz = this.n[0] * this.n[1];
      const N = this.n[0] * this.n[1] * this.n[2];
      this.v = new Int8Array(N); this.tool = new Uint8Array(N);
      this.nc = this.n.map(k => Math.ceil((k - 1) / CH));
      this.dirty = new Set();
      this.reset();
    }
    get count() { return this.v.length; }
    /**
     * Start from something other than a plain block (op 2: the op 1 part turned over).  fn(x, y, z) gives the signed
     * distance in mm (positive in material) at a point of this block's frame.
     */
    setInitial(fn, toolFn) {
      const [n0, n1, n2] = this.n, h = this.h, o = this.o, init = new Int8Array(this.v.length), initT = new Uint8Array(this.v.length);
      let idx = 0;
      for (let k = 0; k < n2; k++) for (let j = 0; j < n1; j++) for (let i = 0; i < n0; i++, idx++) {
        const x = o[0] + i * h, y = o[1] + j * h, z = o[2] + k * h, q = Math.round(fn(x, y, z) / h * SCALE);
        init[idx] = q > CLAMP ? CLAMP : q < -CLAMP ? -CLAMP : q;
        if (toolFn && q > -2 * SCALE && q < 2 * SCALE) initT[idx] = toolFn(x, y, z);
      }
      this.init = init; this.initT = initT; this.reset();
    }
    /** tool that cut nearest grid point (0 = untouched) */
    toolAt(x, y, z) {
      const h = this.h, o = this.o, [n0, n1, n2] = this.n;
      const i = Math.round((x - o[0]) / h), j = Math.round((y - o[1]) / h), k = Math.round((z - o[2]) / h);
      if (i < 0 || j < 0 || k < 0 || i >= n0 || j >= n1 || k >= n2) return 0;
      const id = i + j * n0 + k * n0 * n1; if (this.tool[id]) return this.tool[id];
      // the cut face lies between points: look one step around
      for (let d = 1; d < 7; d++) { const s = [1, n0, n0 * n1][(d - 1) >> 1] * (d & 1 ? 1 : -1), q = id + s; if (q >= 0 && q < this.tool.length && this.tool[q]) return this.tool[q]; }
      return 0;
    }
    /** signed distance (mm, positive in material) at a point, trilinear between grid points; air outside the grid */
    sample(x, y, z) {
      const h = this.h, o = this.o, [n0, n1, n2] = this.n;
      const fx = (x - o[0]) / h, fy = (y - o[1]) / h, fz = (z - o[2]) / h;
      if (fx < 0 || fy < 0 || fz < 0 || fx > n0 - 1 || fy > n1 - 1 || fz > n2 - 1) return -CLAMP * h / SCALE;
      const i = Math.min(n0 - 2, fx | 0), j = Math.min(n1 - 2, fy | 0), k = Math.min(n2 - 2, fz | 0), u = fx - i, w = fy - j, t = fz - k;
      const v = this.v, sy = n0, sz = n0 * n1, b = i + j * sy + k * sz;
      const l = (p, q) => p + (q - p) * u;
      const a0 = l(v[b], v[b + 1]), a1 = l(v[b + sy], v[b + sy + 1]), a2 = l(v[b + sz], v[b + sz + 1]), a3 = l(v[b + sy + sz], v[b + sy + sz + 1]);
      const r = (a0 + (a1 - a0) * w) + ((a2 + (a3 - a2) * w) - (a0 + (a1 - a0) * w)) * t;
      return r * h / SCALE;
    }
    /**
     * The separate pieces of material in the horizontal slice at height z (4-connected): Int32Array of labels per (i, j),
     * 0 = air, and the cell count of each label.
     */
    islands(z) {
      const [n0, n1] = this.n, k = Math.max(0, Math.min(this.n[2] - 1, Math.round((z - this.o[2]) / this.h))), v = this.v, base = k * n0 * n1;
      const lab = new Int32Array(n0 * n1), size = [0], stack = [];
      for (let s = 0; s < n0 * n1; s++) {
        if (lab[s] || v[base + s] <= 0) continue;
        const L = size.length; size.push(0); lab[s] = L; stack.push(s);
        while (stack.length) {
          const c = stack.pop(); size[L]++;
          const i = c % n0, j = (c / n0) | 0;
          const nb = [i > 0 ? c - 1 : -1, i < n0 - 1 ? c + 1 : -1, j > 0 ? c - n0 : -1, j < n1 - 1 ? c + n0 : -1];
          for (const d of nb) if (d >= 0 && !lab[d] && v[base + d] > 0) { lab[d] = L; stack.push(d); }
        }
      }
      return { lab, size, k };
    }
    reset() {
      if (this.init) {
        this.v.set(this.init); this.tool.set(this.initT); this.dirty.clear(); this.cutCount = 0;
        for (let a = 0; a < this.nc[0]; a++) for (let b = 0; b < this.nc[1]; b++) for (let c = 0; c < this.nc[2]; c++) this.dirty.add(a + ',' + b + ',' + c);
        return;
      }
      const [n0, n1, n2] = this.n, h = this.h, o = this.o, mn = this.min, mx = this.max, v = this.v;
      let idx = 0;
      for (let k = 0; k < n2; k++) {
        const z = o[2] + k * h, dz0 = z - mn[2], dz1 = mx[2] - z;
        for (let j = 0; j < n1; j++) {
          const y = o[1] + j * h, dy0 = y - mn[1], dy1 = mx[1] - y;
          for (let i = 0; i < n0; i++, idx++) {
            const x = o[0] + i * h, dx0 = x - mn[0], dx1 = mx[0] - x;
            const ins = Math.min(dx0, dx1, dy0, dy1, dz0, dz1);
            let d;
            if (ins >= 0) d = ins;
            else { const ex = Math.max(0, -dx0, -dx1), ey = Math.max(0, -dy0, -dy1), ez = Math.max(0, -dz0, -dz1); d = -Math.hypot(ex, ey, ez); }
            const q = Math.round(d / h * SCALE); v[idx] = q > CLAMP ? CLAMP : q < -CLAMP ? -CLAMP : q;
          }
        }
      }
      this.tool.fill(0);
      this.dirty.clear();
      for (let a = 0; a < this.nc[0]; a++) for (let b = 0; b < this.nc[1]; b++) for (let c = 0; c < this.nc[2]; c++) this.dirty.add(a + ',' + b + ',' + c);
      this.cutCount = 0;
    }
    /** Does the swept tool's box touch the block at all?  (cheap test before cut) */
    touches(p0, p1, a, t) {
      const L = t.L, r = t.r + 2 * this.h;
      for (let i = 0; i < 3; i++) {
        const lo = Math.min(p0[i], p1[i], p0[i] + a[i] * L, p1[i] + a[i] * L) - r, hi = Math.max(p0[i], p1[i], p0[i] + a[i] * L, p1[i] + a[i] * L) + r;
        if (hi < this.min[i] || lo > this.max[i]) return false;
      }
      return true;
    }
    /**
     * Does the non-cutting part of the tool (shank / holder) go into material on a move?  Nothing is removed.
     * segs: [{ s0, s1, r }] spans along the tool axis measured from the tip (mm), e.g. shank above the flutes, then holder.
     * Samples the field on rings round the axis along each span, at points along the move; returns the deepest
     * penetration found (mm, 0 = clear).  Only counts points more than tol inside the material (default one grid step).
     */
    holderHit(p0, p1, a, segs, tol) {
      const h = this.h, mn = this.min, mx = this.max; tol = tol == null ? h : tol;
      let R = 0, S0 = Infinity, S1 = -Infinity;
      for (const g of segs) if (g.s1 > g.s0 && g.r > 0) { R = Math.max(R, g.r); S0 = Math.min(S0, g.s0); S1 = Math.max(S1, g.s1); }
      if (!(S1 > S0)) return 0;
      for (let i = 0; i < 3; i++) {                                     // box of the swept spans against the block
        const c = [p0[i] + a[i] * S0, p0[i] + a[i] * S1, p1[i] + a[i] * S0, p1[i] + a[i] * S1];
        if (Math.max(...c) + R < mn[i] - tol || Math.min(...c) - R > mx[i] + tol) return 0;
      }
      // two unit vectors square to the axis
      const ref = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      let u = [a[1] * ref[2] - a[2] * ref[1], a[2] * ref[0] - a[0] * ref[2], a[0] * ref[1] - a[1] * ref[0]];
      const ul = Math.hypot(u[0], u[1], u[2]); u = u.map(c => c / ul);
      const w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), nm = Math.min(60, Math.max(1, Math.ceil(len / Math.max(2 * h, R / 2))));
      const NA = 12, cs = [], sn = [];
      for (let q = 0; q < NA; q++) { cs.push(Math.cos(2 * Math.PI * q / NA)); sn.push(Math.sin(2 * Math.PI * q / NA)); }
      let worst = 0;
      const c = [0, 0, 0];
      for (let m = 0; m <= nm; m++) {
        const f = m / nm, px = p0[0] + (p1[0] - p0[0]) * f, py = p0[1] + (p1[1] - p0[1]) * f, pz = p0[2] + (p1[2] - p0[2]) * f;
        for (const g of segs) {
          if (!(g.s1 > g.s0) || !(g.r > 0)) continue;
          const sa = g.s0 + h, ns = Math.max(1, Math.ceil((g.s1 - sa) / Math.max(2 * h, 3)));
          if (sa >= g.s1) continue;
          const rr = Math.max(0, g.r - h);                                  // stay a grid step inside the surface
          for (let k = 0; k <= ns; k++) {
            const s = sa + (g.s1 - sa) * k / ns;
            c[0] = px + a[0] * s; c[1] = py + a[1] * s; c[2] = pz + a[2] * s;
            if (c[0] < mn[0] - R || c[0] > mx[0] + R || c[1] < mn[1] - R || c[1] > mx[1] + R || c[2] < mn[2] - R || c[2] > mx[2] + R) continue;
            let d = this.sample(c[0], c[1], c[2]); if (d > worst) worst = d;
            for (let q = 0; q < NA; q++) {
              const ox = (u[0] * cs[q] + w[0] * sn[q]) * rr, oy = (u[1] * cs[q] + w[1] * sn[q]) * rr, oz = (u[2] * cs[q] + w[2] * sn[q]) * rr;
              d = this.sample(c[0] + ox, c[1] + oy, c[2] + oz); if (d > worst) worst = d;
            }
          }
        }
      }
      return worst > tol ? worst : 0;
    }
    /**
     * Cut one move.  Returns { cut: grid points turned from material into air, deep: of those, how many were at least
     * one grid step inside the material (a rapid that does this went into the stock) }.
     */
    cut(p0, p1, a, t, toolId) {
      const out = { cut: 0, deep: 0 };
      if (!this.touches(p0, p1, a, t)) return out;
      const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], da = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
      const perp = Math.hypot(d[0] - a[0] * da, d[1] - a[1] * da, d[2] - a[2] * da);
      const n = perp > this.h && Math.abs(da) > this.h / 2 ? Math.min(400, Math.ceil(Math.abs(da) / (this.h / 2))) : 1;
      const q0 = [0, 0, 0], q1 = [0, 0, 0];
      for (let s = 0; s < n; s++) {
        for (let i = 0; i < 3; i++) { q0[i] = p0[i] + d[i] * s / n; q1[i] = p0[i] + d[i] * (s + 1) / n; }
        this._sweep(q0, q1, a, t, toolId || 1, out);
      }
      return out;
    }
    _sweep(q0, q1, a, t, toolId, out) {
      const h = this.h, inv = SCALE / h, far = 4 * h, o = this.o, [n0, n1, n2] = this.n, v = this.v, tl = this.tool;
      const a0 = a[0], a1 = a[1], a2 = a[2];
      const s0 = q0[0] * a0 + q0[1] * a1 + q0[2] * a2, s1 = q1[0] * a0 + q1[1] * a1 + q1[2] * a2;
      const sTip = Math.min(s0, s1), sBack = Math.max(s0, s1) + t.L;
      // the path projected on the plane square to the tool axis (through the origin)
      const b0 = [q0[0] - a0 * s0, q0[1] - a1 * s0, q0[2] - a2 * s0], b1 = [q1[0] - a0 * s1, q1[1] - a1 * s1, q1[2] - a2 * s1];
      const e = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]], ee = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
      const rMax = t.r;
      // grid range
      const lo = [0, 0, 0], hi = [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        const c = [q0[i], q1[i], q0[i] + a[i] * t.L, q1[i] + a[i] * t.L];
        lo[i] = Math.max(0, Math.floor((Math.min(...c) - rMax - far - o[i]) / h));
        hi[i] = Math.min(this.n[i] - 1, Math.ceil((Math.max(...c) + rMax + far - o[i]) / h));
        if (lo[i] > hi[i]) return;
      }
      const flat = t.type === 'flat';
      let cmin = [1e9, 1e9, 1e9], cmax = [-1, -1, -1], changed = false;
      // per-row clipping (conservative, with a cell and a grid step to spare): only the run of the row whose points can lie
      // within far of the tool is visited; every point skipped would have been skipped by the tests below anyway
      const cx = (b0[0] + b1[0]) / 2, cy = (b0[1] + b1[1]) / 2, cz = (b0[2] + b1[2]) / 2;
      const Rc = rMax + far + h + Math.sqrt(ee) / 2, R2 = Rc * Rc, A = 1 - a0 * a0, sLoX = sTip - far - h, sHiX = sBack + far + h;
      for (let k = lo[2]; k <= hi[2]; k++) {
        const z = o[2] + k * h;
        for (let j = lo[1]; j <= hi[1]; j++) {
          const y = o[1] + j * h;
          const yz = y * a1 + z * a2;
          let xLo = -Infinity, xHi = Infinity;
          // along the axis: s from tip - far to back + far
          if (a0 > 1e-9 || a0 < -1e-9) { const p = (sLoX - yz) / a0, q = (sHiX - yz) / a0; xLo = Math.min(p, q); xHi = Math.max(p, q); }
          else if (yz < sLoX || yz > sHiX) continue;
          // square to the axis: within Rc of the middle of the projected path
          if (A > 1e-9) {
            const B = cx + a0 * yz, C = cx * cx + (y - cy) * (y - cy) + (z - cz) * (z - cz) - yz * yz - R2, disc = B * B - A * C;
            if (disc < 0) continue;
            const sq = Math.sqrt(disc); xLo = Math.max(xLo, (B - sq) / A); xHi = Math.min(xHi, (B + sq) / A);
          }
          const iLo = Math.max(lo[0], Math.floor((xLo - o[0]) / h) - 1), iHi = Math.min(hi[0], Math.ceil((xHi - o[0]) / h) + 1);
          let idx = iLo + j * n0 + k * n0 * n1;
          for (let i = iLo; i <= iHi; i++, idx++) {
            const old = v[idx];
            if (old <= -CLAMP) continue;                                   // air already
            const x = o[0] + i * h;
            const xa = x * a0 + y * a1 + z * a2, s = xa - sTip, back = sBack - xa;
            if (s < -far || back < -far) continue;
            // distance from the projected path
            let px = x - b0[0], py = y - b0[1], pz = z - b0[2], u = 0;
            if (ee > 1e-12) { u = (px * e[0] + py * e[1] + pz * e[2]) / ee; if (u < 0) u = 0; else if (u > 1) u = 1; }
            px -= e[0] * u; py -= e[1] * u; pz -= e[2] * u;
            const rho2 = px * px + py * py + pz * pz - xa * xa;
            const rho = rho2 > 0 ? Math.sqrt(rho2) : 0;
            if (rho - rMax > far) continue;
            const R = flat ? rMax : radiusAt(t, s);
            let f = R - rho; if (s < f) f = s; if (back < f) f = back;     // inside-distance of the tool (positive inside)
            let q = Math.round(-f * inv); if (q < -CLAMP) q = -CLAMP;
            if (q < old) {
              v[idx] = q; changed = true;
              if (q <= 0) tl[idx] = toolId;
              if (old > 0 && q <= 0) { out.cut++; if (old >= SCALE) out.deep++; }
              if (i < cmin[0]) cmin[0] = i; if (i > cmax[0]) cmax[0] = i;
              if (j < cmin[1]) cmin[1] = j; if (j > cmax[1]) cmax[1] = j;
              if (k < cmin[2]) cmin[2] = k; if (k > cmax[2]) cmax[2] = k;
            }
          }
        }
      }
      if (!changed) return;
      this.cutCount += out.cut;
      // chunks whose cells use a changed point
      const c0 = cmin.map((m, i) => this._cr(i, m)[0]), c1 = cmax.map((m, i) => this._cr(i, m)[1]);
      for (let a = c0[0]; a <= c1[0]; a++) for (let b = c0[1]; b <= c1[1]; b++) for (let c = c0[2]; c <= c1[2]; c++) this.dirty.add(a + ',' + b + ',' + c);
    }
    /** chunks whose surface uses grid point p on axis ax (a chunk meshes the cells from one point before it to its end) */
    _cr(ax, p) { return [Math.max(0, Math.floor((p - 1) / CH)), Math.min(this.nc[ax] - 1, Math.floor((p + 1) / CH))]; }
    /** Compact copy of the material (run-length coded; most of a block is solid or air), to go back without cutting again */
    snapshot() { return { v: rle(this.v), t: rle(this.tool), cutCount: this.cutCount }; }
    restore(s) {
      // only the chunks whose material differs need a new surface
      const nv = this._scratch || (this._scratch = new Int8Array(this.v.length));
      unrle(s.v, nv); unrle(s.t, this.tool); this.cutCount = s.cutCount;
      const v = this.v, [n0, n1] = this.n, row = new Uint8Array(this.nc[0]);
      for (let k = 0; k < this.n[2]; k++) for (let j = 0; j < n1; j++) {
        const base = j * n0 + k * n0 * n1; let any = false; row.fill(0);
        for (let i = 0; i < n0; i++) if (v[base + i] !== nv[base + i]) { const [a0, a1] = this._cr(0, i); for (let a = a0; a <= a1; a++) row[a] = 1; any = true; }
        if (!any) continue;
        const [b0, b1] = this._cr(1, j), [c0, c1] = this._cr(2, k);
        for (let a = 0; a < row.length; a++) if (row[a]) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) this.dirty.add(a + ',' + b + ',' + c);
      }
      v.set(nv);
    }
    /** Material volume in mm^3: each grid point stands for one cell, filled by 0.5 + its distance to the surface */
    volume() {
      let c = 0; const v = this.v, k = 1 / SCALE;
      for (let i = 0; i < v.length; i++) { const x = v[i]; if (x >= SCALE / 2) c += 1; else if (x > -SCALE / 2) c += 0.5 + x * k; }
      return c * this.h ** 3;
    }

    /**
     * Surface of one chunk (surface nets).  Returns { pos: Float32Array, nrm: Float32Array, tool: Uint8Array (per vertex,
     * 0 = untouched stock face), idx: Uint32Array } in the block's frame, or null when the chunk has no surface.
     */
    mesh(cx, cy, cz) {
      const [n0, n1, n2] = this.n, h = this.h, o = this.o, v = this.v, tl = this.tool, sy = n0, sz = n0 * n1;
      const i0 = cx * CH, j0 = cy * CH, k0 = cz * CH;
      const i1 = Math.min(i0 + CH, n0 - 1), j1 = Math.min(j0 + CH, n1 - 1), k1 = Math.min(k0 + CH, n2 - 1);
      const a0 = Math.max(0, i0 - 1), b0 = Math.max(0, j0 - 1), c0 = Math.max(0, k0 - 1);
      const W = i1 - a0, H = j1 - b0, D = k1 - c0;
      if (W <= 0 || H <= 0 || D <= 0) return null;
      const vid = new Int32Array(W * H * D).fill(-1);
      const pos = [], nrm = [], tools = [], ind = [];
      const corner = new Float32Array(8), cidx = new Int32Array(8);
      const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
      for (let k = c0; k < k1; k++) for (let j = b0; j < j1; j++) for (let i = a0; i < i1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const ii = i + (c & 1), jj = j + ((c >> 1) & 1), kk = k + ((c >> 2) & 1), id = ii + jj * sy + kk * sz;
          cidx[c] = id; corner[c] = v[id]; if (v[id] > 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let px = 0, py = 0, pz = 0, cnt = 0;
        for (const [e0, e1] of EDGES) {
          const g0 = corner[e0] > 0, g1 = corner[e1] > 0; if (g0 === g1) continue;
          const tt = corner[e0] / (corner[e0] - corner[e1]);
          px += (e0 & 1) + ((e1 & 1) - (e0 & 1)) * tt; py += ((e0 >> 1) & 1) + (((e1 >> 1) & 1) - ((e0 >> 1) & 1)) * tt; pz += ((e0 >> 2) & 1) + (((e1 >> 2) & 1) - ((e0 >> 2) & 1)) * tt; cnt++;
        }
        px /= cnt; py /= cnt; pz /= cnt;
        // outward normal = minus the gradient of the field (trilinear, at the vertex)
        const c = corner, ux = px, uy = py, uz = pz;
        let gx = (1 - uy) * (1 - uz) * (c[1] - c[0]) + uy * (1 - uz) * (c[3] - c[2]) + (1 - uy) * uz * (c[5] - c[4]) + uy * uz * (c[7] - c[6]);
        let gy = (1 - ux) * (1 - uz) * (c[2] - c[0]) + ux * (1 - uz) * (c[3] - c[1]) + (1 - ux) * uz * (c[6] - c[4]) + ux * uz * (c[7] - c[5]);
        let gz = (1 - ux) * (1 - uy) * (c[4] - c[0]) + ux * (1 - uy) * (c[5] - c[1]) + (1 - ux) * uy * (c[6] - c[2]) + ux * uy * (c[7] - c[3]);
        const gl = Math.hypot(gx, gy, gz) || 1;
        let tid = 0; for (let q = 0; q < 8; q++) if (corner[q] <= 0 && tl[cidx[q]]) { tid = tl[cidx[q]]; break; }
        vid[(i - a0) + (j - b0) * W + (k - c0) * W * H] = pos.length / 3;
        pos.push(o[0] + (i + px) * h, o[1] + (j + py) * h, o[2] + (k + pz) * h);
        nrm.push(-gx / gl, -gy / gl, -gz / gl); tools.push(tid);
      }
      const V = (i, j, k) => (i < a0 || j < b0 || k < c0 || i >= i1 || j >= j1 || k >= k1) ? -1 : vid[(i - a0) + (j - b0) * W + (k - c0) * W * H];
      const quad = (q0, q1, q2, q3, flip) => {
        if (q0 < 0 || q1 < 0 || q2 < 0 || q3 < 0) return;
        if (flip) ind.push(q0, q2, q1, q0, q3, q2); else ind.push(q0, q1, q2, q0, q2, q3);
      };
      // edges owned by this chunk: those starting at grid points of the chunk
      for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const id = i + j * sy + k * sz, in0 = v[id] > 0;
        if (j > 0 && k > 0 && (v[id + 1] > 0) !== in0) quad(V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k), !in0);
        if (i > 0 && k > 0 && (v[id + sy] > 0) !== in0) quad(V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1), !in0);
        if (i > 0 && j > 0 && (v[id + sz] > 0) !== in0) quad(V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k), !in0);
      }
      if (!ind.length) return null;
      return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), tool: new Uint8Array(tools), idx: new Uint32Array(ind) };
    }
  }

  function rle(a) {
    const vals = [], lens = []; let i = 0; const n = a.length;
    while (i < n) { const x = a[i]; let j = i + 1; while (j < n && a[j] === x && j - i < 65535) j++; vals.push(x); lens.push(j - i); i = j; }
    return { vals: Int16Array.from(vals), lens: Uint16Array.from(lens) };
  }
  function unrle(r, out) { let p = 0; for (let k = 0; k < r.vals.length; k++) { out.fill(r.vals[k], p, p + r.lens[k]); p += r.lens[k]; } }

  /** The cutting shape of a tool from the shop's description (T10 1/2 FLAT ENDMILL, 25/64 MM CARB DRILL, ...) */
  function profileFromDesc(desc, dia, cutLen) {
    const d = (desc || '').toUpperCase(), r = dia / 2, L = Math.max(cutLen, r);
    if (/LOLLI|UNDERCUT/.test(d)) return { type: 'lollipop', r, L, neck: 0.45 * r };
    if (/BALL/.test(d)) return { type: 'ball', r, L };
    if (/SPOT|CENTER|CENTRE|CHAMF|CSINK|COUNTERSINK/.test(d)) return { type: 'cone', r, L, tan: Math.tan(45 * Math.PI / 180) };
    if (/DRILL/.test(d)) return { type: 'cone', r, L, tan: Math.tan(59 * Math.PI / 180) };
    return { type: 'flat', r, L };
  }

  return { Stock, radiusAt, profileFromDesc, SCALE, CH };
});
