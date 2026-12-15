'use strict';
// Validate containment and separation on the developed outlines, then integrate
// the actual DXF curves (including signed circular segments) for the cut list.
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function inside(p,loop) {
  let yes=false;
  for(let i=0,j=loop.length-1;i<loop.length;j=i++) {
    const a=loop[i],b=loop[j];
    if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])) yes=!yes;
  }
  return yes;
}
function segmentsTouch(a,b,c,d) {
  if (Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||
      Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))return false;
  return cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0;
}
function containment(loops) {
  const boxes=loops.map((loop,k)=>{
    const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    for(const p of loop)for(let i=0;i<2;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}
    if(k && !inside(loop[0],loops[0]))throw Error('Internal cut outside the blank');
    return {k,lo,hi,loop};
  }).sort((a,b)=>a.lo[0]-b.lo[0]);
  for(let i=0;i<boxes.length;i++) {
    const a=boxes[i];
    for(let j=i+1;j<boxes.length && boxes[j].lo[0]<=a.hi[0];j++) {
      const b=boxes[j];
      if(a.hi[1]<b.lo[1]||b.hi[1]<a.lo[1])continue;
      if(a.k&&b.k&&(inside(a.loop[0],b.loop)||inside(b.loop[0],a.loop)))throw Error('Nested hole profiles');
      for(let u=0;u<a.loop.length;u++)for(let v=0;v<b.loop.length;v++)
        if(segmentsTouch(a.loop[u],a.loop[(u+1)%a.loop.length],b.loop[v],b.loop[(v+1)%b.loop.length]))
          throw Error('Cut profiles intersect or touch');
    }
  }
}
function shape(e) {
  if(e.type==='LINE')return {a:e.a,b:e.b,area:cross([0,0],e.a,e.b)/2,length:dist(e.a,e.b)};
  if(!(e.r>0)) throw Error('Nonpositive cut radius');
  if(e.type==='CIRCLE')return {area:Math.PI*e.r*e.r,length:2*Math.PI*e.r};
  if(e.type!=='ARC')throw Error('Unexpected cut entity');
  const point=deg=>[e.c[0]+e.r*Math.cos(deg*Math.PI/180),e.c[1]+e.r*Math.sin(deg*Math.PI/180)];
  const a=point(e.a0),b=point(e.a1),phi=((e.a1-e.a0+360)%360)*Math.PI/180;
  return {a,b,area:(cross([0,0],a,b)+e.r*e.r*(phi-Math.sin(phi)))/2,length:e.r*phi};
}
function dimensions(entities,tol) {
  let area=0,length=0,profiles=0;
  for(const layer of ['OUTLINE','HOLES']) {
    const cuts=entities.filter(e=>e.layer===layer).map(shape);
    const sign=layer==='OUTLINE'?1:-1;
    let i=0;
    while(i<cuts.length) {
      const first=cuts[i++];
      profiles++;
      length+=first.length;
      if(!first.a){area+=sign*first.area;continue;}
      // DXF arcs are always counterclockwise, so an emitted arc may need
      // reversing to follow the writer's continuous contour.
      const next=cuts[i];
      if(!next?.a)throw Error('Single open cut segment');
      const reverse=Math.min(dist(first.b,next.a),dist(first.b,next.b))>tol;
      const start=reverse?first.b:first.a;
      let end=reverse?first.a:first.b, integral=reverse?-first.area:first.area;
      while(dist(start,end)>tol) {
        const s=cuts[i++];
        if(!s?.a)throw Error('Incomplete cut chain');
        length+=s.length;
        if(dist(s.a,end)<=tol){integral+=s.area;end=s.b;}
        else if(dist(s.b,end)<=tol){integral-=s.area;end=s.a;}
        else throw Error('DXF cut chain is out of order');
      }
      area+=sign*Math.abs(integral);
    }
  }
  if(!(area>0&&length>0&&Number.isFinite(length+area))) throw Error('Invalid net area or cut length');
  return {netArea:area,cutLength:length,profiles};
}
module.exports={containment,dimensions};
