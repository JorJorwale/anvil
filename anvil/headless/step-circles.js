'use strict';
// Equal chords alone cannot distinguish a drilled hole from a regular polygon.
// Measure full revolutions from the STEP cylinder records, independent of the
// flat loop fitter. Sum triangle areas in unwrapped (angle, axial height)
// coordinates so this also works with split faces and uneven chord steps.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function cylinderRadii(solid,T) {
  const c=solid.curves;
  if(!c)return [];
  const groups=[];
  const mapping=c.surfs.map(s=>{
    if(s.t!=='cyl')return null;
    return {d:s.d,o:s.o,r:s.r,lo:Infinity,hi:-Infinity,area:0};
  });
  for(let i=0;i<c.tri.length;i++) {
    const rec=c.recs[c.tri[i]-1], g=rec&&mapping[rec.s];
    if(!g)continue;
    const vectors=[],heights=[];
    for(let j=0;j<3;j++) {
      const k=3*solid.triangles[3*i+j];
      const p=sub(solid.positions.slice(k,k+3),g.o),z=dot(p,g.d);
      heights.push(z);vectors.push(p.map((x,l)=>x-z*g.d[l]));
      g.lo=Math.min(g.lo,z);g.hi=Math.max(g.hi,z);
    }
    const angle=v=>Math.atan2(dot(g.d,cross(vectors[0],v)),dot(vectors[0],v));
    g.area+=Math.abs(angle(vectors[1])*(heights[2]-heights[0])-angle(vectors[2])*(heights[1]-heights[0]))/2;
  }
  // A U channel may have coaxial holes through both flanges. Merge
  // angular sectors only at the same axial station.
  for(const s of mapping) {
    if(!s||!Number.isFinite(s.lo))continue;
    const center=s.o.map((x,i)=>x+s.d[i]*(s.hi+s.lo)/2);
    const hit=groups.find(g=>Math.abs(g.r-s.r)<1e-6*T &&
      Math.abs(dot(g.d,s.d))>1-1e-9 && Math.hypot(...sub(center,g.center))<1e-5*T &&
      Math.abs((g.hi-g.lo)-(s.hi-s.lo))<1e-5*T);
    if(hit) hit.area+=s.area;
    else groups.push({...s,center});
  }
  return groups.filter(g=>Math.abs(g.hi-g.lo-T)<T*1e-4 && Math.abs(g.area/T-2*Math.PI)<1e-4).map(g=>g.r);
}
function verify(solid,T,entities,units) {
  const radii=cylinderRadii(solid,T).sort((a,b)=>a-b);
  const output=entities.filter(e=>e.type==='CIRCLE').map(e=>e.r).sort((a,b)=>a-b);
  const tol=units==='mm'?.002:.002/25.4;
  if(radii.length!==output.length || output.some((r,i)=>Math.abs(r-radii[i])>tol))
    throw Error('STEP has '+radii.length+' full cylindrical walls and DXF has '+output.length+
      ' circles. Check for a faceted hole, a polygon fitted as a circle, or a changed radius');
  return radii.length;
}
module.exports={cylinderRadii,verify};
