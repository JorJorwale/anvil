'use strict';
// rfSB. node anvil/headless/step-corner-test.js [--native] [--full | fixture IDs]
// --polylines also checks R12 and R2000 closed polylines with arc bulges.
// --occt-import uses the app's OpenCascade importFile / finishImport path for
// every STEP. The default uses it for one mixed plate to test engine switching.
// --consumers checks the drawing, sheet nest, cut list and face export.
// --slots checks rotated slots through drawing and DXF export.
// An optional --save=NEW_DIR writes only generated fixtures and test evidence.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {Kernel:K,Exchange:X,OcctKernel:O,CSG:C}=require('./load').load({occt:true});
const source=require('./step-corner-source'), D=require('./dxf-check');
const args=process.argv.slice(2), native=args.includes('--native'), full=args.includes('--full');
const dest=args.find(x=>x.startsWith('--save='))?.slice(7);
const ids=args.filter(x=>!x.startsWith('--'));
const rotation=(x,y)=>Math.abs((x-y+540)%360-180);
function same(a,b,tol){
  if(a.type!==b.type||a.layer!==b.layer)return false;
  const near=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<=tol;
  if(a.type==='LINE')return near(a.a,b.a)&&near(a.b,b.b)||near(a.a,b.b)&&near(a.b,b.a);
  if(!near(a.c,b.c)||Math.abs(a.r-b.r)>tol)return false;
  return a.type==='CIRCLE'||rotation(a.a0,b.a0)<1e-4&&rotation(a.a1,b.a1)<1e-4;
}
function counts(es){
  const n={};
  for(const e of es){const k=e.type+'@'+e.layer;n[k]=(n[k]||0)+1;}
  return Object.keys(n).sort().map(k=>n[k]+' '+k).join(', ');
}
// Recover explicit segments from the default, joined-contour DXF representation.
// A negative bulge traverses the same circular arc with swapped endpoints.
function segments(e){
  if(e.type==='CIRCLE')return [e];
  assert.ok(['POLYLINE','LWPOLYLINE'].includes(e.type)&&e.closed,'unjoined polyline');
  const layer=e.layer;
  return e.pts.map((a,i)=>{
    const b=e.pts[(i+1)%e.pts.length], bulge=e.bulges[i];
    if(!bulge)return {type:'LINE',layer,a,b};
    const k=(1/bulge-bulge)/4;
    const c=[(a[0]+b[0])/2-k*(b[1]-a[1]),(a[1]+b[1])/2+k*(b[0]-a[0])];
    const r=Math.hypot(a[0]-c[0],a[1]-c[1]);
    const angle=p=>(360+Math.atan2(p[1]-c[1],p[0]-c[0])*180/Math.PI)%360;
    return {type:'ARC',layer,c,r,a0:angle(bulge>0?a:b),a1:angle(bulge>0?b:a)};
  });
}
function verify(dx,ref,f,poly=false){
  const entities=D.parse(dx).entities;
  const parsed=poly?entities.flatMap(segments):entities;
  const left=parsed.slice();
  for(const target of ref.out){
    const i=left.findIndex(e=>same(e,target,.002*f.scale));
    if(i<0)throw Error('got '+counts(parsed)+' expected '+counts(ref.out)+' missing '+JSON.stringify(target));
    left.splice(i,1);
  }
  if(left.length)throw Error('unexpected '+counts(left));
  const check=D.check(dx,{units:f.units});
  assert.ok(check.ok,check.errors.join(' '));
  assert.equal(check.loops.length,ref.groups.length+1,'closed cut loop count');
  assert.ok(check.loops.every(l=>l.closed),'open loop');
}
function fixtures(){
  if(ids.length)return ids;
  const cases=new Set();
  for(const u of ['mm','in']){
    for(const kind of ['channel','acute','obtuse','uneven'])cases.add(kind+'-16-'+u+'-std');
    for(const k of ['round','arc','slot','corner','chain','mixed','near','flange','outer','web'])
      cases.add(k+'-16-'+u+'-std');
    for(const k of ['web','near','flange','mixed','round'])cases.add(k+'-16-'+u+'-small');
    if(full){
      for(const n of [3,6,8,12,16,20,24,32,48,64,96]){
        for(const k of ['near','flange','outer','web'])cases.add(k+'-'+n+'-'+u+'-std');
        cases.add('web-'+n+'-'+u+'-small');
      }
    }
  }
  if(full)for(let n=3;n<=96;n++)cases.add('web-'+n+'-mm-std');
  return [...cases];
}
function build(m){
  const b=K.rebuild(m);
  assert.deepEqual(Object.values(b.errors||{}),[]);
  assert.ok(b.body,'No body');
  return b;
}
function exact(oc,m,exp){
  const v=O.build(oc,K,m,{exports:exp});
  if(!v.valid||v.bodies!==1||v.unsupported?.length||exp&&!v.step)
    throw Error('OCCT failed: '+JSON.stringify([v.errors,v.unsupported,v.exportError]));
  return v;
}
function inserted(f,text,oc,viaOcct){
  let r;
  if(viaOcct){
    const raw=O.importFile(oc,'step',text);
    assert.ok(!raw.heal?.failed,'STEP healing failed');
    r=X.finishImport('step',{units:f.units},raw.solids,1,[]);
    Object.assign(r,{format:'step',name:f.id,file:f.id+'.step'});
  }else r=X.importFile(f.id+'.step',text,{units:f.units});
  assert.equal(r.solids.length,1);
  assert.deepEqual(r.warnings||[],[]);
  const m=X.newPartFromImport({...r,brep:{format:'step',text}});
  new K.Builder(m).insertBends(f.fixed,{thickness:f.T,kFactor:f.k});
  return m;
}
async function run(){
  const flags=['--slots','--consumers','--native','--polylines','--occt-import','--full'];
  for(const arg of args)if(arg.startsWith('--')&&!flags.includes(arg)&&!/^--save=.+/.test(arg))
    throw Error('Unknown option '+arg);
  const tests=fixtures();
  for(const id of tests)assert.match(id,/^(web|near|flange|outer|arc|round|chain|mixed|slot|corner|channel|acute|obtuse|uneven)-[1-9]\d?-(mm|in)-(std|small)$/);
  if(dest)fs.mkdirSync(require('./step-batch').local(path.resolve(dest),true));
  const {oc}=await require('./occt').loadOpenCascade({native});
  const results=[], engine=native?'native':'wasm';
  const views=require('./step-corner-views');
  if(args.includes('--consumers'))views.orientation();
  if(args.includes('--slots'))views.slots(oc);
  let fail=0, shown=0;
  for(const id of tests){
    const f=source.make(K,id), ref=source.drawing(f);
    let base,occ;
    for(const writer of ['sketch','anvil',engine]){
      const viaOcct=args.includes('--occt-import')||(!full&&id==='mixed-16-mm-std'&&writer===engine);
      let m=f.m,b,text,wall,problem;
      try{
        base??=build(m);
        if(writer===engine)occ??=exact(oc,m,true);
        if(writer!=='sketch'){
          text=writer==='anvil'?X.exportSTEP(m,base):occ.step;
          if(dest&&!full)fs.writeFileSync(path.join(dest,id+'-'+writer+'.step'),text);
          wall=source.walls(text,ref,f.bent);
          m=inserted(f,text,oc,viaOcct);
          b=build(m);
        }else b=base;
      }catch(e){problem=e;}
      for(const reader of ['anvil',engine]){
        const row={id,writer,reader,wall,importer:writer==='sketch'?null:viaOcct?engine:'anvil'};
        try{
          if(problem)throw problem;
          let body=b;
          if(reader!== 'anvil'){
            const v=writer==='sketch'?(occ??=exact(oc,m,true)):exact(oc,m,false);
            body=O.toBuild(v,b,K.meshFromBody(b.body),null,C,K);
          }
          const mesh=K.meshFromBody(body.body);
          const flat=K.flatPattern(m,body,mesh);
          assert.deepEqual(flat.warnings||[],[]);
          assert.equal(flat.bends.length,f.bendCount);
          for(const bend of flat.bends){
            assert.ok(Math.abs(bend.angle-f.sweep)<1e-4,'bend angle');
            assert.ok(Math.abs(bend.R-f.R)<.002*f.scale,'bend radius');
            assert.ok(Math.abs(bend.ba-(f.R+f.k*f.T)*f.sweep*Math.PI/180)<.002*f.scale,'bend allowance');
          }
          const opts={style:'entities',version:'R2000',notes:false,bendLines:false};
          const dx=K.exportDXFFlat(flat,f.units,opts);
          if(dest&&!full)fs.writeFileSync(path.join(dest,id+'-'+writer+'-'+reader+'.dxf'),dx);
          row.actual=counts(D.parse(dx).entities);
          verify(dx,ref,f);
          const corners=K.flatDXFCorners(flat,f.units,opts);
          assert.equal(corners.length,flat.corners.length,'writer lost a source corner');
          const audit=D.audit(dx,{units:f.units,corners,requireCorners:true});
          assert.ok(audit.ok,audit.errors.join(' '));
          if(args.includes('--polylines'))for(const version of ['R12','R2000']){
            const poly=K.exportDXFFlat(flat,f.units,{version,notes:false,bendLines:false});
            verify(poly,ref,f,true);
            row[version]=true;
          }
          if(args.includes('--consumers')){
            views.consumers(m,body,mesh,flat,f,ref.out);
            row.consumers=true;
          }
          row.pass=true;
        }catch(e){
          row.pass=false;row.error=e.message;
          if(shown++<8)console.log(id,writer,reader,e.message.slice(0,176));
          fail++;
        }
        results.push(row);
      }
    }
    if(results.length%180===0)console.log('progress',results.length,'failed',fail);
  }
  if(dest)fs.writeFileSync(path.join(dest,'results.json'),JSON.stringify(results,null,2));
  console.log(engine,tests.length+' fixtures',results.length-fail+'/'+results.length+' geometry checks passed');
  if(fail)process.exitCode=1;
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});

