'use strict';
// A STEP product is a definition. Its placements are quantities, not copies of the mesh.
// Keep different definitions separate even when they have the same name.
function inventory(result) {
  const { assembly: a, solids } = result;
  const rows = [], counts = new Map(), seen = new Set(), order = [], active = new Set();
  function visit(i) {
    if (active.has(i)) throw Error('Cyclic STEP product structure');
    if (seen.has(i)) return;
    const d = a.docs[i];
    if (!d) throw Error('Missing STEP product ' + i);
    active.add(i);
    for (const c of d.components || []) visit(c.doc);
    active.delete(i);
    seen.add(i);
    order.push(i);
  }
  function add(index, product, doc, qty) {
    const solid = solids[index];
    if (!solid) throw Error('Missing STEP body ' + index);
    rows.push({ index, product: product || solid.name, body: solid.name, doc, qty });
  }
  if (!a) solids.forEach((s, i) => add(i, solids.length === 1 ? result.name : s.name, null, 1));
  else {
    visit(a.root);
    counts.set(a.root, 1);
    for (const i of order.reverse()) {
      const d = a.docs[i], qty = counts.get(i);
      if (!Number.isSafeInteger(qty)) throw Error('Invalid component quantity');
      for (const c of d.components || []) counts.set(c.doc, (counts.get(c.doc) || 0) + qty);
      for (const k of d.solids || []) add(k, d.name, i, qty);
      if (!(d.solids || []).length && !(d.components || []).length)
        rows.push({ product: d.name, doc: i, qty, reason: 'Empty STEP product' });
    }
    const used = new Set(rows.map(r => r.index));
    solids.forEach((s, index) => {
      if (!used.has(index)) rows.push({ index, body: s.name, qty: null, reason: 'No assembly placement' });
    });
  }
  return rows;
}

// A face centroid may be inside a cutout. Pick the incenter of the triangle with
// the most clearance from its edges. Kernel face picking uses model coordinates.
function fixedPoint(mesh, face) {
  const xyz = mesh.positions64, end = 9 * (face.start + face.count);
  let best = 0, point;
  for (let i = 9 * face.start; i < end; i += 9) {
    const [x,y,z,u,v,w,p,q,r] = xyz.subarray(i, i + 9);
    const a = Math.hypot(u-p,v-q,w-r), b = Math.hypot(x-p,y-q,z-r), c = Math.hypot(x-u,y-v,z-w);
    const s = (a+b+c)/2, radius2 = (s-a)*(s-b)*(s-c)/s;
    if (radius2 > best) {
      best = radius2;
      point = [(a*x+b*u+c*p)/(2*s), (a*y+b*v+c*q)/(2*s), (a*z+b*w+c*r)/(2*s)];
    }
  }
  return point;
}

function validateOptions(o) {
  if (!['mm','in','auto'].includes(o.units)) throw Error('Choose mm, in or auto units');
  if (o.method !== 'steel' && o.method !== 'k') throw Error('Choose a K-factor or steel MIB');
  if (o.method === 'k' && !(Number.isFinite(o.k) && o.k >= 0 && o.k <= 1)) throw Error('K-factor must be in [0,1]');
  if (o.method === 'steel' && o.k != null) throw Error('Choose only one bend method');
}
function mib(T,R,angle) { return (0.71*T + 1.57*R)*angle/90; }

function rebuild(K, model) {
  const build = K.rebuild(model);
  const errors = Object.values(build.errors || {});
  if (errors.length) throw Error(String(errors[0]));
  if (!build.body) throw Error('No solid after rebuild');
  return build;
}

// No guessed tooling radius. Only existing round bends qualify for automatic development.
function recognize(K, X, result, index) {
  const units = result.units, solid = result.solids[index];
  const check = require('./step-check');
  const holes = check.topology(solid);
  const make = () => X.newPartFromImport({ format:'step', file:result.file, units, name:solid.name, solids:[solid] });
  const body = rebuild(K, make()).body, mesh = K.meshFromBody(body);
  const faces = mesh.faces.slice().sort((a,b) => b.area-a.area);
  const fixed = fixedPoint(mesh, faces[0]);
  if (!fixed) throw Error('No usable fixed face');
  const T = Math.round(K.sheetThicknessAt(body, fixed, units)*1e9)/1e9;
  if (!(T > 0 && Number.isFinite(T))) throw Error('No measurable thickness');
  if (faces[0].area < 16*T*T) throw Error('Stock too thick relative to largest face for automatic selection');
  const rounds = K.insertBendsRounded(body, mesh, T, units);
  if (rounds.some(b => b.hem || b.noWall || b.A >= Math.PI-1e-6)) throw Error('Hem or roll requires manual development');
  check.checkCylinders(solid,T,rounds);
  return { make, mesh, holes, fixed, T, rounds };
}

function inspect(K,X,result,index) {
  const {holes,fixed,T,rounds}=recognize(K,X,result,index);
  return {holes,fixed,thickness:T,radii:rounds.map(b=>b.R).sort((a,b)=>a-b),
    sweeps:rounds.map(b=>b.A*180/Math.PI)};
}

function develop(K, X, result, index, opts) {
  validateOptions(opts);
  const check=require('./step-check');
  const {make,mesh,holes,fixed,T,rounds}=recognize(K,X,result,index);
  const model = make(), builder = new K.Builder(model);
  const settings = { thickness:T, radius:rounds.length ? rounds[0].R : T };
  if (opts.method === 'k') settings.kFactor = opts.k;
  else if (rounds.length) {
    settings.bendAllowanceType = 'table';
    settings.bendTable = { kind:'BA', rows:rounds.map(b => ({
      thickness:T, radius:b.R, angle:b.A*180/Math.PI, value:mib(T,b.R,b.A*180/Math.PI)
    })) };
  }
  builder.insertBends(fixed,settings);
  const build = rebuild(K,model), flat = K.flatPattern(model,build,K.meshFromBody(build.body));
  if (flat.warnings && flat.warnings.length) throw Error(flat.warnings.join(' '));
  if (flat.bends.length !== rounds.length) throw Error('Cannot match every bend to a measured radius');
  const remaining = rounds.slice();
  for (const bend of flat.bends) {
    const {R,angle,ba} = bend;
    const j = remaining.findIndex(r => Math.abs(r.R-R)<1e-6 && Math.abs(angle-r.A*180/Math.PI)<1e-5);
    if (j < 0) throw Error('Unconfirmed bend geometry');
    remaining.splice(j,1);
    const target = opts.method === 'steel' ? mib(T,R,angle) : angle*Math.PI/180*(R+opts.k*T);
    if (!(ba>0 && Math.abs(ba-target)<1e-7 && (opts.method !== 'steel' || bend.method === 'table')))
      throw Error('Bend allowance could not be confirmed');
  }
  const measurements = check.checkFlat(K,mesh,flat,holes,T);
  return { flat, thickness:T, fixed, measurements };
}

module.exports = { inventory, fixedPoint, validateOptions, develop, inspect, mib };
