'use strict';
// rfSB: consumers of the same flat can disagree even when exportDXFFlat is
// correct. Check the geometry sent to each operation, including the drawing.
const assert = require('node:assert/strict');
const Dxf = require('./dxf-check');
const {Kernel, Drawing, Exchange, OcctKernel, CSG} = require('./load').load({occt:true});

function counts(entities) {
  return ['LINE','CIRCLE','ARC'].map(type=>entities.filter(e=>e.type===type).length);
}
function cutLength(edge) {
  if (edge.type==='LINE') return Math.hypot(edge.b[0]-edge.a[0],edge.b[1]-edge.a[1]);
  const degrees=edge.type==='CIRCLE'?360:(edge.a1-edge.a0+360)%360;
  return edge.r*degrees*Math.PI/180;
}
function consumers(model,build,mesh,flat,fixture,expected) {
  const {units,scale,bent}=fixture;
  const want=counts(expected);
  const projection=Drawing.flatProjection(Drawing.flatData(mesh,model,build));
  assert.ok(!projection.error,projection.error);
  const drawing=[projection.lines.visible,projection.circles.visible,projection.arcs.visible];
  assert.deepEqual(drawing.map(list=>list.length),want,'flat drawing');

  const values=Kernel.sheetCutList(model,build,mesh,flat).values;
  const length=values['Cutting Length-Outer']+values['Cutting Length-Inner'];
  const reference=expected.reduce((sum,entity)=>sum+cutLength(entity),0);
  assert.ok(Math.abs(length-reference)<.002*scale,'cut list length '+length+' vs '+reference);

  const nest=globalThis.Nest;
  const part=nest.flatPart(flat,'Blank',1);
  const sheet=nest.run([part],{width:150*scale,height:145*scale,margin:scale,cell:.5*scale});
  assert.equal(sheet.placed,1,'nest placement');
  const entities=Dxf.parse(nest.sheetDXF(sheet,0,units,{version:'R2000'})).entities;
  assert.deepEqual(counts(entities.filter(e=>e.layer==='CUT')),want,'nested sheet');

  // A formed part's largest face is only one web. Export the face of the
  // unfolded body instead, and also the original face for unbent plates.
  const unfolded=Kernel.flatBody(model,build,flat);
  const meshes=[Kernel.meshFromBody(unfolded.body)];
  if (!bent) meshes.push(mesh);
  for (const body of meshes) {
    const largest=body.faces.reduce((i,face,j)=>body.faces[i].area>face.area?i:j,0);
    const dx=Kernel.exportDXFFace(body,largest,units,{style:'entities',version:'R2000'});
    assert.deepEqual(counts(Dxf.parse(dx).entities),want,'face DXF');
  }
}

// The two end caps and their common tangent lines have known positions.
// Use the original dimensions even when the arc count happens to be right.
function verifySlot(lines,arcs,circles,radius,length,x,y,dx,dy) {
  const close=(a,b)=>Math.abs(a-b)<.0001;
  const hit=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<.0001;
  const ends=[[x-dx*length/2,y-dy*length/2],[x+dx*length/2,y+dy*length/2]];
  assert.equal(circles.length,0,'slot replaced by circle');
  assert.equal(arcs.length,2,'slot cap count');
  assert.equal(lines.length,6,'four outside edges and two tangents');
  for (const sign of [-1,1]) {
    const center=ends[sign<0?0:1];
    const arc=arcs.find(a=>hit(a.c,center));
    assert.ok(arc && close(arc.r,radius) && close((arc.a1-arc.a0+360)%360,180),'cap center, radius or sweep');
    const mid=(arc.a0+90)*Math.PI/180;
    assert.ok(close(Math.cos(mid)*dx+Math.sin(mid)*dy,sign),'inverted cap');
    const [p,q]=ends.map(e=>[e[0]-sign*dy*radius,e[1]+sign*dx*radius]);
    assert.ok(lines.some(l=>hit(l,p)&&hit(l.slice(2),q)||hit(l,q)&&hit(l.slice(2),p)),'missing tangent');
  }
}
function slots(oc) {
  let checked=0;
  for (const radius of [1.5875,7]) for (const length of [2,20]) for (const angle of [0,17,90]) {
    const x=30,y=-20,dx=Math.cos(angle*Math.PI/180),dy=Math.sin(angle*Math.PI/180);
    const original=Kernel.newModel('Slot'), builder=new Kernel.Builder(original);
    builder.units('mm');
    builder.sheet(2,2,.5);
    builder.sketch('Top').rect(0,-40,60,40)
      .slot(x-dx*length/2,y-dy*length/2,x+dx*length/2,y+dy*length/2,2*radius)
      .end().baseFlange();
    const text=Exchange.exportSTEP(original,Kernel.rebuild(original));
    const input=Exchange.importFile('slot.step',text,{units:'mm'});
    const imported=Exchange.newPartFromImport({...input,brep:{format:'step',text}});
    new Kernel.Builder(imported).insertBends([10,2,10],{thickness:2,kFactor:.5});
    for (const model of [original,imported]) for (const exact of [false,true]) {
      try {
        let build=Kernel.rebuild(model),mesh=Kernel.meshFromBody(build.body);
        if (exact) {
          const result=OcctKernel.build(oc,Kernel,model,{});
          assert.ok(result.valid);
          build=OcctKernel.toBuild(result,build,mesh,null,CSG,Kernel);
          mesh=Kernel.meshFromBody(build.body);
        }
        const flat=Kernel.flatPattern(model,build,mesh);
        const options={style:'entities',version:'R2000',notes:false,bendLines:false};
        const cut=Dxf.parse(Kernel.exportDXFFlat(flat,'mm',options)).entities;
        const all=type=>cut.filter(e=>e.type===type);
        verifySlot(all('LINE').map(l=>[...l.a,...l.b]),all('ARC'),all('CIRCLE'),radius,length,30,20,dx,dy);
        const view=Drawing.flatProjection(Drawing.flatData(mesh,model,build));
        const offset=model===imported?10:0;
        verifySlot(view.lines.visible,view.arcs.visible,view.circles.visible,radius,length,x-offset,y+offset,dx,dy);
        checked++;
      } catch (err) {
        throw Error(JSON.stringify({radius,length,angle,exact,imported:model===imported})+' '+err.message);
      }
    }
  }
  assert.equal(checked,48);
  console.log('PASS slot radii, sweep, direction and tangent endpoints in 48 DXFs and drawings');
}
// Exercise the packed body used at a worker boundary, rotated grain and the
// original DXF datum. Run once per matrix, independently of individual inputs.
function orientation() {
  const model=Kernel.newModel('Rotated grain');
  const builder=new Kernel.Builder(model);
  builder.units('mm');
  builder.sheet(2,2,.5);
  builder.sketch('Top').rect(-50,55,60,40).polygon(-30,75,5,16,13)
    .circle(-4,75,5).end().baseFlange();
  model.flatGrain={at:[-46,2,-59],dir:[.8,0,.6]};
  const build=Kernel.rebuild(model);
  const packed=build.body.pack();
  const body=CSG.unpack(structuredClone(packed,{transfer:CSG.packTransferables(packed)}));
  const flat=Kernel.flatPattern(model,{...build,body},Kernel.meshFromBody(body));
  assert.deepEqual(flat.warnings,[]);
  for (const origin of [true,false]) {
    const options={style:'entities',version:'R2000',notes:false,bendLines:false,origin};
    const dx=Kernel.exportDXFFlat(flat,'mm',options);
    const corners=Kernel.flatDXFCorners(flat,'mm',options);
    const audit=Dxf.audit(dx,{units:'mm',corners,requireCorners:true});
    assert.ok(audit.ok,audit.errors.join(' '));
    assert.equal(audit.check.counts['CIRCLE@HOLES'],1);
    assert.equal(audit.check.counts['LINE@HOLES'],16);
    assert.equal(audit.check.counts['LINE@OUTLINE'],4);
    const sides=Dxf.parse(dx).entities.filter(e=>e.type==='LINE'&&e.layer==='HOLES');
    assert.ok(sides.every(e=>Math.abs(cutLength(e)-10*Math.sin(Math.PI/16))<1e-5));
  }
  console.log('PASS worker packing, rotated grain and both DXF origins');
}
module.exports={consumers,slots,orientation};
