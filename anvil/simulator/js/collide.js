/* Collision checking between sets of triangles that move rigidly (head, tool, table, fixtures ...).
 * Each set keeps its triangles in the frame of one scene node and a bounding-volume tree over them.
 * Two sets are tested with their current world matrices; a hit = two triangles that really cross.
 */
(function () {
  'use strict';
  const T = THREE;

  class TriSet {
    /** node: the scene node the set moves with.  items: [{ mesh, meta }] ; meta = fn(triIndex) -> id, or a constant id. */
    constructor(name, node, items, clip) {
      this.name = name; this.node = node;
      // clip = [x0, y0, z0, x1, y1, z1] in the node's frame: triangles wholly outside it are left out
      const keep = clip ? (p, o) => {
        for (let a = 0; a < 3; a++) {
          const lo = Math.min(p[o + a], p[o + 3 + a], p[o + 6 + a]), hi = Math.max(p[o + a], p[o + 3 + a], p[o + 6 + a]);
          if (hi < clip[a] || lo > clip[a + 3]) return false;
        }
        return true;
      } : null;
      node.updateWorldMatrix(true, false);
      const inv = new T.Matrix4().copy(node.matrixWorld).invert();
      let n = 0;
      for (const it of items) { const g = it.mesh.geometry; n += (g.index ? g.index.count : g.getAttribute('position').count) / 3; }
      this.n = n; this.p = new Float32Array(n * 9); this.id = new Int32Array(n);
      let o = 0; const v = new T.Vector3(), m = new T.Matrix4();
      for (const it of items) {
        const mesh = it.mesh; mesh.updateWorldMatrix(true, false);
        m.multiplyMatrices(inv, mesh.matrixWorld);
        const pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.index;
        const tri = idx ? idx.count / 3 : pos.count / 3;
        const ident = m.equals(new T.Matrix4());
        for (let t = 0; t < tri; t++) {
          for (let k = 0; k < 3; k++) {
            v.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + k) : t * 3 + k); if (!ident) v.applyMatrix4(m);
            this.p[o * 9 + k * 3] = v.x; this.p[o * 9 + k * 3 + 1] = v.y; this.p[o * 9 + k * 3 + 2] = v.z;
          }
          if (keep && !keep(this.p, o * 9)) continue;
          this.id[o++] = typeof it.meta === 'function' ? it.meta(t) : it.meta;
        }
      }
      this.n = o;
      this.build();
    }
    build() {
      const n = this.n, p = this.p;
      const cen = new Float32Array(n * 3), order = new Int32Array(n);
      for (let i = 0; i < n; i++) { order[i] = i; for (let a = 0; a < 3; a++) cen[i * 3 + a] = (p[i * 9 + a] + p[i * 9 + 3 + a] + p[i * 9 + 6 + a]) / 3; }
      const maxNodes = Math.max(1, 2 * n);
      this.bb = new Float32Array(maxNodes * 6); this.kid = new Int32Array(maxNodes * 2); this.nn = 0; this.order = order;
      const LEAF = 6;
      const mk = (s, e) => {
        const id = this.nn++, b = this.bb, o6 = id * 6;
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let i = s; i < e; i++) { const t = order[i] * 9; for (let k = 0; k < 9; k += 3) { const x = p[t + k], y = p[t + k + 1], z = p[t + k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } }
        b[o6] = x0; b[o6 + 1] = y0; b[o6 + 2] = z0; b[o6 + 3] = x1; b[o6 + 4] = y1; b[o6 + 5] = z1;
        if (e - s <= LEAF) { this.kid[id * 2] = -(s + 1); this.kid[id * 2 + 1] = e - s; return id; }
        const ax = (x1 - x0 >= y1 - y0 && x1 - x0 >= z1 - z0) ? 0 : (y1 - y0 >= z1 - z0 ? 1 : 2);
        const sub = Array.prototype.slice.call(order, s, e).sort((a, c) => cen[a * 3 + ax] - cen[c * 3 + ax]);
        for (let i = 0; i < sub.length; i++) order[s + i] = sub[i];
        const mid = (s + e) >> 1;
        const l = mk(s, mid), r = mk(mid, e);
        this.kid[id * 2] = l; this.kid[id * 2 + 1] = r; return id;
      };
      if (n) mk(0, n);
    }
  }

  // segment p-q against triangle a b c  (Moller-Trumbore), all plain numbers
  function segTri(px, py, pz, qx, qy, qz, ax, ay, az, bx, by, bz, cx, cy, cz) {
    const dx = qx - px, dy = qy - py, dz = qz - pz;
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (det > -1e-12 && det < 1e-12) return false;
    const f = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az;
    const u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
    const qx2 = sy * e1z - sz * e1y, qy2 = sz * e1x - sx * e1z, qz2 = sx * e1y - sy * e1x;
    const v = f * (dx * qx2 + dy * qy2 + dz * qz2); if (v < 0 || u + v > 1) return false;
    const t = f * (e2x * qx2 + e2y * qy2 + e2z * qz2);
    return t >= 0 && t <= 1;
  }
  // are the three corners of Q strictly on one side of the plane of P?
  function oneSide(P, Q) {
    const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], vx = P[6] - P[0], vy = P[7] - P[1], vz = P[8] - P[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const d0 = nx * (Q[0] - P[0]) + ny * (Q[1] - P[1]) + nz * (Q[2] - P[2]), d1 = nx * (Q[3] - P[0]) + ny * (Q[4] - P[1]) + nz * (Q[5] - P[2]), d2 = nx * (Q[6] - P[0]) + ny * (Q[7] - P[1]) + nz * (Q[8] - P[2]);
    return (d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0);
  }
  function triTri(A, B) {
    if (oneSide(A, B) || oneSide(B, A)) return false;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (segTri(A[i * 3], A[i * 3 + 1], A[i * 3 + 2], A[j * 3], A[j * 3 + 1], A[j * 3 + 2], B[0], B[1], B[2], B[3], B[4], B[5], B[6], B[7], B[8])) return true;
      if (segTri(B[i * 3], B[i * 3 + 1], B[i * 3 + 2], B[j * 3], B[j * 3 + 1], B[j * 3 + 2], A[0], A[1], A[2], A[3], A[4], A[5], A[6], A[7], A[8])) return true;
    }
    return false;
  }

  const _m = new T.Matrix4(), _inv = new T.Matrix4();
  const _A = new Float64Array(9), _B = new Float64Array(9);
  /** First pair of crossing triangles between sets a and b at their current world matrices, or null.
   *  accept(idA, idB) may reject a pair (known overlap, allowed contact); the search then goes on.
   *  Call node.updateWorldMatrix / scene.updateMatrixWorld before. */
  function hit(a, b, accept) {
    if (!a.n || !b.n) return null;
    _inv.copy(a.node.matrixWorld).invert(); _m.multiplyMatrices(_inv, b.node.matrixWorld);   // b-local -> a-local
    const e = _m.elements, ab = a.bb, bb = b.bb;
    const stack = [0, 0];
    while (stack.length) {
      const nb = stack.pop(), na = stack.pop();
      // b's box into a's frame
      const o = nb * 6, cx = (bb[o] + bb[o + 3]) / 2, cy = (bb[o + 1] + bb[o + 4]) / 2, cz = (bb[o + 2] + bb[o + 5]) / 2;
      const hx = (bb[o + 3] - bb[o]) / 2, hy = (bb[o + 4] - bb[o + 1]) / 2, hz = (bb[o + 5] - bb[o + 2]) / 2;
      const tx = e[0] * cx + e[4] * cy + e[8] * cz + e[12], ty = e[1] * cx + e[5] * cy + e[9] * cz + e[13], tz = e[2] * cx + e[6] * cy + e[10] * cz + e[14];
      const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz, ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz, ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz;
      const p = na * 6;
      if (tx - ex > ab[p + 3] || tx + ex < ab[p] || ty - ey > ab[p + 4] || ty + ey < ab[p + 1] || tz - ez > ab[p + 5] || tz + ez < ab[p + 2]) continue;
      const al = a.kid[na * 2] < 0, bl = b.kid[nb * 2] < 0;
      if (al && bl) {
        const as = -a.kid[na * 2] - 1, ac = a.kid[na * 2 + 1], bs = -b.kid[nb * 2] - 1, bc = b.kid[nb * 2 + 1];
        for (let j = 0; j < bc; j++) {
          const tb = b.order[bs + j], q = tb * 9;
          for (let k = 0; k < 9; k += 3) { const x = b.p[q + k], y = b.p[q + k + 1], z = b.p[q + k + 2]; _B[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; _B[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; _B[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
          for (let i = 0; i < ac; i++) {
            const ta = a.order[as + i], r = ta * 9;
            for (let k = 0; k < 9; k++) _A[k] = a.p[r + k];
            if (triTri(_A, _B) && (!accept || accept(a.id[ta], b.id[tb]))) return { a: a.id[ta], b: b.id[tb], ta, tb };
          }
        }
      } else if (bl || (!al && (ab[p + 3] - ab[p]) + (ab[p + 4] - ab[p + 1]) + (ab[p + 5] - ab[p + 2]) > 2 * (ex + ey + ez))) {
        stack.push(a.kid[na * 2], nb, a.kid[na * 2 + 1], nb);
      } else {
        stack.push(na, b.kid[nb * 2], na, b.kid[nb * 2 + 1]);
      }
    }
    return null;
  }

  // ---- near-miss clearance: smallest gap between two sets that do not touch
  const _d = new Float64Array(6);
  // squared distance point p to triangle T (Ericson, closest point on triangle)
  function ptTri2(px, py, pz, T) {
    const ax = T[0], ay = T[1], az = T[2];
    const abx = T[3] - ax, aby = T[4] - ay, abz = T[5] - az, acx = T[6] - ax, acy = T[7] - ay, acz = T[8] - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let cx, cy, cz;
    if (d1 <= 0 && d2 <= 0) { cx = ax; cy = ay; cz = az; }
    else {
      const bpx = px - T[3], bpy = py - T[4], bpz = pz - T[5];
      const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { cx = T[3]; cy = T[4]; cz = T[5]; }
      else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); cx = ax + v * abx; cy = ay + v * aby; cz = az + v * abz; }
        else {
          const cpx = px - T[6], cpy = py - T[7], cpz = pz - T[8];
          const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
          if (d6 >= 0 && d5 <= d6) { cx = T[6]; cy = T[7]; cz = T[8]; }
          else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); cx = ax + w * acx; cy = ay + w * acy; cz = az + w * acz; }
            else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); cx = T[3] + w * (T[6] - T[3]); cy = T[4] + w * (T[7] - T[4]); cz = T[5] + w * (T[8] - T[5]); }
              else { const den = 1 / (va + vb + vc), v = vb * den, w = vc * den; cx = ax + abx * v + acx * w; cy = ay + aby * v + acy * w; cz = az + abz * v + acz * w; }
            }
          }
        }
      }
    }
    return (px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2;
  }
  // squared distance between segments p1-q1 and p2-q2 (Ericson)
  function segSeg2(P, i, Q, j) {
    const p1x = P[i * 3], p1y = P[i * 3 + 1], p1z = P[i * 3 + 2], i2 = ((i + 1) % 3) * 3;
    const p2x = Q[j * 3], p2y = Q[j * 3 + 1], p2z = Q[j * 3 + 2], j2 = ((j + 1) % 3) * 3;
    const d1x = P[i2] - p1x, d1y = P[i2 + 1] - p1y, d1z = P[i2 + 2] - p1z, d2x = Q[j2] - p2x, d2y = Q[j2 + 1] - p2y, d2z = Q[j2 + 2] - p2z;
    const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
    const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
    let s, t;
    if (a <= 1e-12 && e <= 1e-12) { s = t = 0; }
    else if (a <= 1e-12) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
    else {
      const c = d1x * rx + d1y * ry + d1z * rz;
      if (e <= 1e-12) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
      else {
        const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
        s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
      }
    }
    const x = p1x + d1x * s - (p2x + d2x * t), y = p1y + d1y * s - (p2y + d2y * t), z = p1z + d1z * s - (p2z + d2z * t);
    return x * x + y * y + z * z;
  }
  function triDist2(A, B, lim2) {
    let m = lim2;
    for (let k = 0; k < 3; k++) {
      let d = ptTri2(A[k * 3], A[k * 3 + 1], A[k * 3 + 2], B); if (d < m) m = d;
      d = ptTri2(B[k * 3], B[k * 3 + 1], B[k * 3 + 2], A); if (d < m) m = d;
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const d = segSeg2(A, i, B, j); if (d < m) m = d; }
    return m;
  }
  /** Smallest gap (< clr) between sets a and b at their current world matrices: { d, a, b } or null.
   *  Triangle pairs that really cross are left out (those are collisions, reported by hit).  accept as in hit. */
  function near(a, b, clr, accept) {
    if (!a.n || !b.n || !(clr > 0)) return null;
    _inv.copy(a.node.matrixWorld).invert(); _m.multiplyMatrices(_inv, b.node.matrixWorld);
    const e = _m.elements, ab = a.bb, bb = b.bb;
    let best2 = clr * clr, best = clr, res = null;
    const stack = [0, 0];
    while (stack.length) {
      const nb = stack.pop(), na = stack.pop();
      const o = nb * 6, cx = (bb[o] + bb[o + 3]) / 2, cy = (bb[o + 1] + bb[o + 4]) / 2, cz = (bb[o + 2] + bb[o + 5]) / 2;
      const hx = (bb[o + 3] - bb[o]) / 2, hy = (bb[o + 4] - bb[o + 1]) / 2, hz = (bb[o + 5] - bb[o + 2]) / 2;
      const tx = e[0] * cx + e[4] * cy + e[8] * cz + e[12], ty = e[1] * cx + e[5] * cy + e[9] * cz + e[13], tz = e[2] * cx + e[6] * cy + e[10] * cz + e[14];
      const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz + best, ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz + best, ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz + best;
      const p = na * 6;
      if (tx - ex > ab[p + 3] || tx + ex < ab[p] || ty - ey > ab[p + 4] || ty + ey < ab[p + 1] || tz - ez > ab[p + 5] || tz + ez < ab[p + 2]) continue;
      const al = a.kid[na * 2] < 0, bl = b.kid[nb * 2] < 0;
      if (al && bl) {
        const as = -a.kid[na * 2] - 1, ac = a.kid[na * 2 + 1], bs = -b.kid[nb * 2] - 1, bc = b.kid[nb * 2 + 1];
        for (let j = 0; j < bc; j++) {
          const tb = b.order[bs + j], q = tb * 9;
          for (let k = 0; k < 9; k += 3) { const x = b.p[q + k], y = b.p[q + k + 1], z = b.p[q + k + 2]; _B[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; _B[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; _B[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
          for (let a3 = 0; a3 < 3; a3++) { _d[a3] = Math.min(_B[a3], _B[a3 + 3], _B[a3 + 6]); _d[a3 + 3] = Math.max(_B[a3], _B[a3 + 3], _B[a3 + 6]); }
          for (let i = 0; i < ac; i++) {
            const ta = a.order[as + i], r = ta * 9, ap = a.p;
            // quick box reject at the current best gap
            let out = false;
            for (let a3 = 0; a3 < 3 && !out; a3++) { const lo = Math.min(ap[r + a3], ap[r + 3 + a3], ap[r + 6 + a3]), hi = Math.max(ap[r + a3], ap[r + 3 + a3], ap[r + 6 + a3]); if (lo - best > _d[a3 + 3] || hi + best < _d[a3]) out = true; }
            if (out) continue;
            for (let k = 0; k < 9; k++) _A[k] = ap[r + k];
            const d2 = triDist2(_A, _B, best2);
            if (d2 >= best2) continue;
            if (accept && !accept(a.id[ta], b.id[tb])) continue;
            if (d2 < 1e-10 || triTri(_A, _B)) continue;   // touching / crossing: a collision, not a near miss
            best2 = d2; best = Math.sqrt(d2); res = { d: best, a: a.id[ta], b: b.id[tb] };
          }
        }
      } else if (bl || (!al && (ab[p + 3] - ab[p]) + (ab[p + 4] - ab[p + 1]) + (ab[p + 5] - ab[p + 2]) > 2 * (ex + ey + ez - 3 * best))) {
        stack.push(a.kid[na * 2], nb, a.kid[na * 2 + 1], nb);
      } else {
        stack.push(na, b.kid[nb * 2], na, b.kid[nb * 2 + 1]);
      }
    }
    return res;
  }

  window.NHP = window.NHP || {};
  window.NHP.TriSet = TriSet; window.NHP.hit = hit; window.NHP.near = near;
})();
