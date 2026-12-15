'use strict';
// Deterministic, independent tangent-length checks. No network or customer data.
// --occt uses the locally installed WebAssembly writer. Each line is one replayable trial.
const fs=require('fs');
const { Kernel:K, Exchange:X, OcctKernel:O }=require('./load').load({occt:true});
const parts=require('./step-parts'),check=require('./step-check');
function sample(id) {
  let state=Math.imul(id+1,2654435761)>>>0;
  const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const units=id%2?'in':'mm', scale=units==='in'?25.4:1;
  const len=x=>+(x/scale).toFixed(6);
  const T=units==='in'?[.0359,.0478,.0598,.0747,.1046,.1196,.125,.1875][Math.floor(rand()*8)]:
    [.8,1,1.2,1.5,2,2.5,3,4][Math.floor(rand()*8)];
  const R=+(T*(.5+Math.floor(rand()*8)*.25)).toFixed(6);
  const W=len(120+rand()*240),H=len(110+rand()*100),L=len(18+rand()*28);
  const A=[30,45,60,75,90,90,90,105,120,135][Math.floor(rand()*10)], n=1+Math.floor(rand()*2);
  const count=1+Math.floor(rand()*4),rad=len(2+rand()*5);
  const method=id%4<2?'steel':'k', k=method==='k'?(.3+Math.floor(rand()*21)*.01):undefined;
  const out=Math.floor(id/4)%2?'mm':'in';
  return {id,units,T,R,W,H,L,A,n,count,rad,method,k,out};
}
function make(s) {
  const {id,units,T,R,W,H,L,A,n,count,rad}=s;
  const m=K.newModel('Trial'+id), b=new K.Builder(m);
  b.units(units);b.sheet(T,R,.42);
  b.sketch('Top').rect(0,-H,W,H).end().baseFlange();
  b.flange(L,[[W/2,T,0],[W/2,T,H]].slice(0,n),{angle:A,position:'bendOutside'});
  const sk=b.sketch('Top');
  for(let j=1;j<=count;j++) sk.circle(j*W/(count+1),-H/2,rad);
  sk.end().extrude(1,{cut:true,throughAll:true,both:true});
  const build=K.rebuild(m);
  if(Object.keys(build.errors).length) throw Error(JSON.stringify(build.errors));
  return {m,build};
}
function test(s,writer,oc) {
  const {m,build}=make(s);
  let data;
  if(writer==='anvil') data=X.exportSTEP(m,build);
  else {
    if(writer==='nurbs')m.stepNurbs=true;
    const v=O.build(oc,K,m,{exports:true});
    if(!v.valid||!v.step) throw Error('OCCT export failed '+(v.exportError||''));
    data=v.step;
  }
  const r=X.importFile('trial.step',data,{units:s.out,assembly:true});
  if(r.warnings.length||r.solids.length!==1) throw Error('STEP read: '+r.warnings.join(' '));
  const {flat,thickness}=parts.develop(K,X,r,0,{method:s.method,k:s.k,units:s.out});
  const dx=check.exportFlat(K,flat,r.units,true);
  require('./step-circles').verify(r.solids[0],thickness,dx.entities,r.units);
  const scale=(s.units==='in'?25.4:1)/(s.out==='in'?25.4:1);
  const BA=s.method==='steel'?(s.T*.71+s.R*1.57)*s.A/90:(s.R+s.T*s.k)*Math.PI*s.A/180;
  const expected=[s.W,s.H+s.n*(s.L+BA)].sort((a,b)=>a-b);
  const actual=dx.size.slice().sort((a,b)=>a-b);
  const circles=dx.entities.filter(e=>e.type==='CIRCLE'&&e.layer==='HOLES');
  if(flat.bends.length!==s.n || circles.length!==s.count) throw Error('Mismatch in circle or bend count');
  const errors=[thickness-s.T*scale,...actual.map((v,i)=>v-expected[i]*scale),
    ...circles.map(e=>e.r-s.rad*scale),...flat.bends.flatMap(b=>[b.R-s.R*scale,b.ba-BA*scale])];
  // Pairwise hole spacing is invariant to fixed face, reflection and rotation.
  const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
  const pitch=s.W*scale/(s.count+1);
  const distances=[],targets=[];
  circles.forEach((e,i)=>circles.slice(i+1).forEach((other,j)=>{
    distances.push(dist(e.c,other.c));targets.push((j+1)*pitch);
  }));
  distances.sort((a,b)=>a-b); targets.sort((a,b)=>a-b);
  errors.push(...distances.map((d,i)=>d-targets[i]));
  const maxMM=Math.max(...errors.map(Math.abs))*(s.out==='in'?25.4:1);
  return {maxMM,ok:maxMM<=.002};
}
async function main() {
  const [start,count,writer,file]=process.argv.slice(2);
  if(!['anvil','occt','nurbs'].includes(writer)||!Number.isInteger(+start)||!Number.isInteger(+count)) throw Error('Use START COUNT anvil|occt|nurbs LOG');
  const oc=writer==='anvil'?null:(await require('./occt').loadOpenCascade()).oc;
  let passed=0,held=0,wrong=0;
  const fd=fs.openSync(file,'wx');
  for(let id=+start;id<+start + +count;id++){
    const s=sample(id),t=Date.now(); let r;
    try{r=test(s,writer,oc); if(r.ok)passed++;else wrong++;}
    catch(e){held++;r={reason:e.message};}
    fs.writeSync(fd,JSON.stringify({...s,writer,...r,ms:Date.now()-t})+'\n');
  }
  fs.closeSync(fd);
  console.log({writer,passed,held,wrong});
  if(wrong||held)process.exitCode=1;
}
if(require.main===module) main().catch(e=>{console.error(e);process.exitCode=2;});
module.exports={sample,make,test};
