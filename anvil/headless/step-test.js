'use strict';
// rfSA — batch workflow integration. Creates a fresh local job under the given
// output parent. No customer models, UI, downloads, or optional engines.
const {strict:assert}=require('assert'),fs=require('fs'),path=require('path');
const {Kernel:K,Exchange:X,Assembly:A}=require('./load').load({});
const {parse,batch,local}=require('./step-batch');
const {inventory,develop}=require('./step-parts');
const checks=require('./step-check'), Dxf=require('./dxf-check');
const corpus=require('../../test-reports/repros/step-flats-parts').parts;
const plate='p.units("mm");p.sketch("Top").rect(0,0,100,60).circle(50,30,10).end().extrude(2);';
function model(name,code) {
  const m=K.newModel(name); K.runScript(m,code); return m;
}
function step(m) {
  const b=m.type==='assembly'?A.rebuild(m):K.rebuild(m);
  assert.deepEqual(Object.keys(b.errors||{}),[]);
  return X.exportSTEP(m,b);
}
function close(actual,expected,tol=1e-5) {
  assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tol,actual+' vs '+expected);
}
function source(id){return corpus.find(p=>p.id===id).code;}
function assembly(n=55) {
  const asm=A.newAssembly('Bin');asm.units='mm';
  const p=model('Bracket',source('Lmm3')), q=model('Plate',plate);
  for(let i=0;i<n;i++) A.insert(asm,{model:i%5<3?p:q},{position:[200*i,0,0]});
  return asm;
}
async function run(parent) {
  const dir=fs.mkdtempSync(local(path.join(parent,'rfSA-'),true));
  const save=(name,text)=>{const f=path.join(dir,name+'.step');fs.writeFileSync(f,text,{flag:'wx'});return f;};
  const out=path.join(dir,'batch');
  for(const args of [['--steel','--k','.3'],['--k','NaN'],['--k','-1'],['--k','1.2'],['--steel','--material','Brass'],['--steel','--timeout','0'],['--steel','--units','m'],[]])
    assert.throws(()=>parse([...args,'--out',out,'example.step']));
  const tree={docs:[
    {components:[{doc:1},{doc:1},{doc:2},{doc:3}]},
    {components:[{doc:2},{doc:2}]},{name:'Panel',solids:[0,1]},{name:'Empty',solids:[]}],root:0};
  const list=inventory({assembly:tree,solids:[{name:'Left'},{name:'Right'}]});
  assert.deepEqual(list.filter(x=>!x.reason).map(x=>x.qty),[5,5]);
  assert.match(list.find(x=>x.reason).reason,/Empty/);
  tree.docs[1].components.push({doc:0});
  assert.throws(()=>inventory({assembly:tree,solids:[]}),/Cyclic/);
  console.log('PASS options, nested quantities, empty product, cycle');
  const asm=save('frame',step(assembly()));
  const files=[asm,save('invalid','invalid STEP data'),save('pocket',step(model('Blind',source('U15').replace('throughAll: true','through: true')))),
    save('crossing',step(model('Crossing',source('Lmm3').replace(/-12,/g,'-8,')))),
    ...['L16','U15','Z135','trayO','hems'].map(id=>save(id,step(model(id,source(id))))),
    save('large-block',step(model('Cube','p.units("mm");p.sketch("Top").rect(0,0,40,40).end().extrude(40);')))];
  const args=parse(['--steel','--out',out,'--marks',...files]);
  const job=await batch(args);
  const held=job.rows.filter(r=>!r.dxf);
  assert.deepEqual(held.map(r=>r.source),['invalid.step','pocket.step','crossing.step','hems.step','large-block.step']);
  assert.match(held[1].reason,/blind pocket/);assert.match(held[3].reason,/Hem/);
  assert.equal(fs.readdirSync(out).filter(f=>f.endsWith('.dxf')).length,6);
  assert.equal(job.files[0].stats.occurrences,55);
  const bracket=job.rows.find(r=>r.product==='Bracket'),plain=job.rows.find(r=>r.product==='Plate');
  assert.equal(bracket.qty,33);assert.equal(plain.qty,22);
  close(plain.netArea,6000-Math.PI*100);
  close(plain.cutLength,320+Math.PI*20);
  close(bracket.netArea,100*90.84-2*Math.PI*16);
  close(bracket.cutLength,2*(100+90.84)+16*Math.PI);
  assert.equal(bracket.counts['CIRCLE@HOLES'],2);
  close(bracket.thickness,3);close(bracket.bends[0].R,3);
  close(bracket.bends[0].ba,6.84);close(bracket.bends[0].moldDeduction,5.16);
  close(bracket.size[0],100);close(bracket.size[1],50+46-5.16);
  const fetchDxf=r=>fs.readFileSync(path.join(out,r.dxf),'utf8');
  const c=Dxf.check(fetchDxf(bracket),{units:'mm'});
  close(Math.abs(c.circles[0].c[0]-c.circles[1].c[0]),50);
  c.circles.forEach(h=>close(h.r,4));
  const bend=Dxf.parse(fetchDxf(bracket)).entities.find(e=>e.layer.startsWith('BEND_'));
  close(bend.a[1],bracket.bends[0].a[1]);
  close(Math.min(bend.a[1],bracket.size[1]-bend.a[1]),40+6.84/2);
  const row=id=>job.rows.find(r=>r.source===id+'.step');
  assert.equal(row('L16').counts['CIRCLE@HOLES'],3);
  assert.equal(row('U15').counts['CIRCLE@HOLES'],3);
  assert.equal(row('trayO').counts['ARC@OUTLINE'],4);
  for(const b of row('Z135').bends) {
    close(b.ba,(.71*.1196+1.57*.12)*b.angle/90);
    close(b.moldDeduction,2*(.1196+.12)*Math.tan(b.angle*Math.PI/360)-b.ba);
  }
  assert.equal(job.materials.reduce((n,g)=>n+g.pieces,0),59);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out,'job.json'))).rows.length,11);
  for(const f of ['parts.csv','materials.csv','bends.csv','index.html']) assert.ok(fs.statSync(path.join(out,f)).size>40);
  await assert.rejects(batch(args),/EEXIST/);
  await assert.rejects(batch({...args,files:[asm,asm]}),/Duplicate/);
  console.log('PASS 55 placements, holes, bends, units, hold cases, output isolation');
  const cut=await batch(parse(['--out',path.join(dir,'cut'),'--k','0.4','--units','in',asm]));
  const x=cut.rows.find(r=>r.product==='Bracket');
  close(x.thickness,3/25.4);
  close(x.size[1],(84+Math.PI/2*(3+.4*3))/25.4);
  assert.ok(!Object.keys(x.counts).some(k=>k.includes('BEND')));
  console.log('PASS K-factor, conversion, cut-only export');
  const inspect=path.join(dir,'inspect');
  const scan=await batch(parse(['--inspect','--out',inspect,asm]));
  assert.equal(scan.rows.filter(r=>r.inspected).length,2);
  assert.equal(fs.readdirSync(inspect).filter(f=>f.endsWith('.dxf')).length,0);
  const plan=JSON.parse(fs.readFileSync(path.join(inspect,'plan.json'),'utf8'));
  assert.ok(plan.items.every(x=>x.method==='hold'));
  const planFile=path.join(dir,'decisions.json');
  const runPlan=async name=>{
    fs.writeFileSync(planFile,JSON.stringify(plan));
    return batch(parse(['--plan',planFile,'--out',path.join(dir,name),asm]));
  };
  assert.ok((await runPlan('hold')).rows.every(x=>x.reason==='Held by plan'));
  const bItem=plan.items.find(x=>x.product==='Bracket');
  Object.assign(bItem,{material:'Steel',method:'steel'});
  Object.assign(plan.items.find(x=>x.product==='Plate'),{material:'Aluminum',method:'k',k:.38});
  const mixed=await runPlan('mixed');
  assert.equal(mixed.materials.length,2);
  assert.equal(mixed.rows.find(x=>x.product==='Bracket').qty,33);
  assert.equal(mixed.rows.find(x=>x.product==='Plate').material,'Aluminum');
  bItem.thickness=4;
  const diff=await runPlan('stock');
  assert.equal(diff.rows.filter(x=>x.dxf).length,1);
  assert.match(diff.rows.find(x=>!x.dxf).reason,/thickness/);
  bItem.thickness=3;bItem.radii=[2];
  assert.match((await runPlan('radius')).rows.find(x=>!x.dxf).reason,/radii/);
  bItem.sha256='0'.repeat(64);
  const stale=await runPlan('stale');
  assert.equal(stale.rows.filter(x=>x.dxf).length,1);
  assert.ok(stale.rows.some(x=>/revision/.test(x.reason)));
  console.log('PASS mixed material, default hold, thickness, radius, stale plan');
  const r=X.importFile('frame.step',fs.readFileSync(asm),{assembly:true,units:'mm'});
  const z=develop(K,X,r,bracket.index,args.options);
  assert.throws(()=>checks.checkFlat(K,{},z.flat,0,z.thickness),/openings/);
  z.flat.loops[0][0][0]=NaN;
  assert.throws(()=>checks.checkFlat(K,{},z.flat,2,z.thickness),/Degenerate/);
  r.solids[0].triangles.length-=3;
  assert.throws(()=>checks.topology(r.solids[0]),/Open/);
  const circles=require('./step-circles');
  const regular=K.newModel('Regular'),pb=new K.Builder(regular);
  pb.units('mm');
  const pts=Array.from({length:16},(_,i)=>[30+7*Math.cos(i*Math.PI/8),20+7*Math.sin(i*Math.PI/8)]);
  pb.sketch('Top').rect(0,0,60,40).polyline(pts,true).end().extrude(2);
  const polygon=X.importFile('regular.step',step(regular),{units:'mm'});
  const shape=develop(K,X,polygon,0,{units:'mm',method:'steel'});
  const candidate=checks.exportFlat(K,shape.flat,'mm',false);
  assert.throws(()=>circles.verify(polygon.solids[0],2,[{type:'CIRCLE',r:7}],'mm'),/full cylindrical/);
  // A future writer may preserve the 16 lines itself, which is also correct.
  if(candidate.counts['CIRCLE@HOLES'])assert.throws(()=>circles.verify(polygon.solids[0],2,candidate.entities,'mm'),/full cylindrical/);
  else assert.equal(candidate.counts['LINE@HOLES'],16);
  console.log('PASS polygon fitted as a circle held');
  const profile=require('./step-profile');
  const square=[[0,0],[10,0],[10,10],[0,10]];
  assert.throws(()=>profile.containment([square,[[5,5],[11,5],[6,6]]]),/intersect/);
  assert.throws(()=>profile.containment([square,[[12,12],[14,12],[13,13]]]),/outside/);
  assert.throws(()=>profile.containment([square,[[1,1],[5,1],[5,5],[1,5]],[[2,2],[3,2],[2,3]]]),/Nested/);
  const semi=profile.dimensions([{type:'LINE',layer:'OUTLINE',a:[-1,0],b:[1,0]},
    {type:'ARC',layer:'OUTLINE',c:[0,0],r:1,a0:0,a1:180}],1e-6);
  close(semi.netArea,Math.PI/2);close(semi.cutLength,Math.PI+2);
  console.log('PASS net area, cut length, containment and curved outline');
  console.log('PASS missing hole, invalid coordinates and open mesh detected');
  console.log('rfSA passed. Outputs in '+dir);
}
if(require.main===module)run(process.argv[2]||process.cwd()).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={run,assembly,step};
