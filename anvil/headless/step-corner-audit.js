'use strict';
// rfSB. Check that source evidence applies only to the two joins of each
// three-LINE run. One confirmed polygon must never exempt a whole part.
const assert=require('node:assert/strict');
const {Kernel:K}=require('./load').load({});
const D=require('./dxf-check'), check=require('./step-check');
for(const units of ['in','mm']){
  const s=units==='mm'?1:1/25.4;
  const p=(x,y)=>[x*s,y*s];
  const poly=x=>Array.from({length:14},(_,i)=>p(x+7*Math.cos(i*Math.PI/7),20+7*Math.sin(i*Math.PI/7)));
  const loops=[[p(0,0),p(70,0),p(70,40),p(0,40)],poly(15),poly(48)];
  const corners=loops.slice(1).flat();
  const flat={loops,bends:[],sheet:{thickness:2*s},size:p(70,40),bbox:{min:p(0,0),max:p(70,40)}};
  const dx=K.exportDXFFlat(flat,units,{version:'R2000',style:'entities',bendLines:false,notes:false});
  const audit=points=>D.audit(dx,{units,corners:points});
  const expect=(points,n)=>{
    const result=audit(points);
    assert.equal(result.ok,false);
    assert.equal(result.errors.length,1);
    assert.match(result.errors[0],new RegExp('^'+n+' runs? of equal LINEs'));
  };
  assert.equal(D.check(dx,{units}).counts['LINE@HOLES'],28);
  expect(undefined,28);
  expect([],28);
  expect(poly(15),14);
  expect(corners.slice(1),2);
  expect(corners.slice(1).concat([null,[],[NaN,NaN]]),2);
  expect(corners.map(([x,y])=>[x+1.2e-6,y]),28);
  assert.ok(audit(corners.map(([x,y])=>[x+6e-7,y-6e-7])).ok);
  assert.ok(audit(corners).ok);
  const absent=D.audit(dx,{units,corners:[...corners,p(32,20)],requireCorners:true});
  assert.equal(absent.ok,false);
  assert.match(absent.errors.join(' '),/1 source corner/);
  // A second contour touching this vertex gives four line ends. It cannot
  // establish which two cuts belong to the original corner.
  const touching=K.exportDXFFlat({...flat,loops:[...loops,[p(22,20),p(27,16),p(27,24)]]},units,
    {version:'R2000',style:'entities',bendLines:false,notes:false});
  assert.match(D.audit(touching,{units,corners,requireCorners:true}).errors.join(' '),/ambiguous.*exactly two/);
  // Model a lost chain of straight edges. An arc can have the same envelope.
  const half=Array.from({length:16},(_,i)=>p(15+7*Math.cos(i*Math.PI/15),20+7*Math.sin(i*Math.PI/15)));
  const bad=K.exportDXFFlat({...flat,loops:[loops[0],half]},units,
    {version:'R2000',style:'entities',bendLines:false,notes:false});
  assert.equal(D.check(bad,{units}).counts['ARC@HOLES'],1);
  assert.match(D.audit(bad,{units,corners:half,requireCorners:true}).errors.join(' '),/16 source corner/);
  // The integration must use the DXF origin and the same export options.
  const shifted=corners.map(([x,y])=>[x+1,y+2]);
  const model={...flat,corners:shifted};
  let opts;
  const writer={
    exportDXFFlat(f,u,o){opts=o;return dx;},
    flatDXFCorners(f,u,o){
      assert.equal(f,model);assert.equal(u,units);assert.equal(o,opts);
      return f.corners.map(([x,y])=>[x-1,y-2]);
    }
  };
  assert.equal(check.exportFlat(writer,model,units,false).counts['LINE@HOLES'],28);
  assert.throws(()=>check.exportFlat({...writer,flatDXFCorners:undefined},model,units,false),/every source corner/);
  assert.throws(()=>check.exportFlat({...writer,flatDXFCorners:()=>corners.slice(1)},model,units,false),/every source corner/);
  assert.throws(()=>check.exportFlat({...writer,flatDXFCorners:()=>shifted},model,units,false),/equal LINEs/);
  console.log('PASS selective corner audit, tolerance, missing evidence, DXF frame ('+units+')');
}
