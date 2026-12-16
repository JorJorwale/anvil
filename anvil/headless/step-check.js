'use strict';
const profile = require('./step-profile');
const Dxf = require('./dxf-check');

// For a connected closed triangulation V - E + F = 2 - 2g. A developable
// blank with g through openings should still have g internal cut loops.
// No inference from the part name, feature history or tessellation density.
function topology(solid) {
  const t = solid.triangles, n = solid.positions.length / 3;
  if (!Number.isInteger(n) || !n || t.length%3 || !t.length || !solid.positions.every(Number.isFinite))
    throw Error('Invalid source mesh');
  const edges = new Map(), parents = new Int32Array(n).fill(-1);
  function root(i) {
    if (parents[i] === -1) parents[i] = i;
    while (i !== parents[i]) i = parents[i] = parents[parents[i]];
    return i;
  }
  for (let i=0; i<t.length; i++) {
    const a=t[i], b=t[i%3===2 ? i-2 : i+1];
    if (!(Number.isInteger(a) && a>=0 && a<n && Number.isInteger(b) && b>=0 && b<n) || a===b)
      throw Error('Degenerate source triangle');
    const key = Math.min(a,b)*n + Math.max(a,b), dir = a<b ? 1 : -1;
    if (!edges.has(key)) edges.set(key,dir);
    else if (edges.get(key) === -dir) edges.set(key,0);
    else throw Error('Non-manifold or inconsistently wound STEP body');
    parents[root(a)] = root(b);
  }
  for (const dir of edges.values()) if (dir) throw Error('Open STEP body');
  const r = root(t[0]);
  let vertices=0;
  for (let i=0; i<n; i++) if (parents[i] !== -1) {
    if (root(i)!==r) throw Error('Several disconnected shells in one body');
    vertices++;
  }
  const holes = 1 - (vertices - edges.size + t.length/3)/2;
  if (!(Number.isInteger(holes) && holes>=0)) throw Error('Unresolved STEP topology');
  return holes;
}

// A cylindrical cut ending inside the stock can be mistaken for an absent
// or a through hole, depending on the fixed side. Test axial span per surface.
function checkCylinders(solid,T,rounds) {
  const c=solid.curves;
  if (!c) return;
  const spans=c.surfs.map(() => [Infinity,-Infinity]);
  const p=solid.positions;
  for (let i=0; i<c.tri.length; i++) {
    const rec=c.recs[c.tri[i]-1], s=rec && c.surfs[rec.s];
    if (!s || s.t!=='cyl') continue;
    const span=spans[rec.s];
    for (let j=3*i; j<3*i+3; j++) {
      const k=3*solid.triangles[j];
      const h=(p[k]-s.o[0])*s.d[0]+(p[k+1]-s.o[1])*s.d[1]+(p[k+2]-s.o[2])*s.d[2];
      span[0]=Math.min(span[0],h); span[1]=Math.max(span[1],h);
    }
  }
  spans.forEach(([lo,hi],i) => {
    if (hi<lo) return;
    const s=c.surfs[i];
    const bend=rounds.some(b => Math.abs(Math.abs(b.d.reduce((v,x,j)=>v+x*s.d[j],0))-1)<1e-6 &&
      Math.min(Math.abs(s.r-b.R),Math.abs(s.r-b.RT))<1e-5*T);
    if (!bend && Math.abs(hi-lo-T)>1e-4*T)
      throw Error('Cylindrical feature does not span one thickness. Check for a blind pocket or forming operation');
  });
}

function checkFlat(K, mesh, flat, holes, T) {
  if (flat.loops.length !== holes+1) throw Error('Source has '+holes+' openings, blank has '+(flat.loops.length-1));
  let area=0;
  flat.loops.forEach((loop,i)=>{
    if (loop.length<3 || loop.some(p=>!p.every(Number.isFinite)) || K.loopSelfCrossing(loop))
      throw Error('Degenerate or crossed cut loop '+(i+1));
    const a=Math.abs(K.signedArea(loop));
    if (!(a>0)) throw Error('Empty cut loop');
    area+=i?-a:a;
  });
  profile.containment(flat.loops);
  // Compare to neutral-axis volume corrected for the chosen allowance.
  const volume=Math.abs(K.massProps(mesh).volume);
  let expected=volume/T;
  for (const b of flat.bends) {
    const len=Math.hypot(b.a[0]-b.b[0],b.a[1]-b.b[1]);
    expected+=len*(b.ba-b.angle*Math.PI/180*(b.R+T/2));
  }
  const relativeError=(area-expected)/expected;
  if (!(area>0 && expected>0 && Math.abs(relativeError)<=0.0025))
    throw Error('Blank area differs from corrected solid volume by '+(relativeError*100).toFixed(3)+'%');
  return { area, volume, expected, relativeError, holes };
}

function exportFlat(K, flat, units, marks) {
  const options={version:'R2000',style:'entities',bendLines:marks,
    bendLayers:'split',etch:false,notes:false};
  const text=K.exportDXFFlat(flat,units,options);
  const corners=flat.corners?.length ? K.flatDXFCorners?.(flat,units,options) : [];
  if (!Array.isArray(corners) || corners.length!==(flat.corners?.length||0))
    throw Error('Could not account for every source corner in DXF coordinates');
  const audit=Dxf.audit(text,{units,corners,requireCorners:true}), c=audit.check;
  if (!audit.ok || !c.ok) throw Error('DXF audit: '+audit.errors.concat(c.errors).join(' '));
  if (c.loops.length!==flat.loops.length || c.loops.some(l=>!l.closed) ||
      c.loops.filter(l=>l.layer==='OUTLINE').length!==1) throw Error('DXF profile count or closure mismatch');
  const entities=Dxf.parse(text).entities;
  const bends=entities.filter(e=>/^BEND_/.test(e.layer));
  if (entities.some(e=>!['HOLES','OUTLINE','BEND_UP','BEND_DOWN'].includes(e.layer) ||
    !['LINE','CIRCLE','ARC'].includes(e.type))) throw Error('Unexpected DXF entity or layer');
  if (bends.length !== (marks?flat.bends.length:0)) throw Error('DXF bend line count mismatch');
  const tol=units==='mm'?.002:.00008;
  for (let i=0;i<bends.length;i++) {
    const e=bends[i], b=flat.bends[i];
    const near=(p,q)=>p.every((x,j)=>Math.abs(x-q[j]+flat.bbox.min[j])<tol);
    if (e.type!=='LINE'||e.layer!==(b.up?'BEND_UP':'BEND_DOWN')||
      !((near(e.a,b.a)&&near(e.b,b.b))||(near(e.a,b.b)&&near(e.b,b.a)))) throw Error('Bend mark placement mismatch');
  }
  const size=c.extents.max.map((v,i)=>v-c.extents.min[i]);
  if (size.some((v,i)=>!(v>0 && Math.abs(v-flat.size[i])<tol))) throw Error('DXF extents differ from flat size');
  const metrics=profile.dimensions(entities,tol/10);
  if(metrics.profiles!==flat.loops.length) throw Error('Cut chain count mismatch');
  return { text, entities, counts:c.counts, size, gap:c.gap, metrics };
}
module.exports={topology,checkCylinders,checkFlat,exportFlat};
