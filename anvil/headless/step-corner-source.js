'use strict';
// rfSB. Independent source data for the corner regression. Deliberately limited
// to the analytic, single-solid test fixtures, not a general STEP importer.
const assert=require('node:assert/strict');

function make(K,id) {
  const [kind,sides,u,size]=id.split('-'), n=Number(sides), inch=u==='in', scale=inch?1/25.4:1;
  const mul=x=>x*scale, pair=p=>p.map(mul), T=mul(2), radius=size==='small'?1.5875:7;
  const m=K.newModel(id), p=new K.Builder(m);
  const bendCount=kind==='channel'?2:+['near','flange','acute','obtuse'].includes(kind);
  const bent=bendCount>0, outside=['acute','obtuse','channel'].includes(kind);
  const R=outside ? mul(3) : T, k=outside ? 0.44 : 0.5;
  const sweep=kind==='acute'?60:kind==='obtuse'?135:90;
  const length=outside?mul(32):mul(40);
  p.units(u);p.sheet(T,R,k);
  const s=p.sketch('Top');
  const pts=Array.from({length:n},(_,i)=>{
    const index=kind==='uneven'?i+.15*(i%2):i;
    const a=(kind==='chain'?Math.PI/(n-1):2*Math.PI/n)*index;
    const centerY=kind==='near'?-4.2-radius:['flange','channel'].includes(kind)?20:-20;
    return pair([30+radius*Math.cos(a),centerY+radius*Math.sin(a)]);
  });
  if(kind==='outer')s.polyline(pts,true);
  else if(kind==='corner')s.line(...pair([0,-40,60,-40])).line(...pair([60,-40,60,-7]))
    .arc(...pair([53,-7,7]),0,90).line(...pair([53,0,0,0])).line(...pair([0,0,0,-40]));
  else s.rect(...pair([0,-40,60,40]));
  if(['web','mixed','chain','uneven','acute','obtuse'].includes(kind))s.polyline(pts,true);
  if(['mixed','round'].includes(kind))s.circle(...pair([48,-20,radius]));
  if(kind==='slot')s.slot(...pair([20,-20,40,-20,2*radius]));
  if(kind==='arc')s.arc(...pair([30,-20,radius]),0,180).line(...pair([30-radius,-20,30+radius,-20]));
  s.end().baseFlange();
  if(bent){
    const edges=[pair([30,2,0]),pair([30,2,40])].slice(0,bendCount);
    p.flange(length,edges,{angle:sweep,position:outside?'bendOutside':'inside'});
    if(kind==='channel'){
      // Cut only the second wall. A through cut in both directions would
      // accidentally test a pair of coaxial openings.
      p.sketch('Front',mul(35)).polyline(pts,true).end().extrude(1,{cut:true,throughAll:true});
    }else if(!outside){
      p.sketch(kind==='flange'?'Front':'Top').polyline(pts,true).end().extrude(1,{cut:true,throughAll:true,both:true});
    }
  }
  const fixed=pair(kind==='outer'?[30,2,20]:[10,2,10]);
  return {m,T,R,k,kind,bent,bendCount,length,sweep,outside,fixed,scale,units:u,id};
}

// These dimensions come from the input, before any call to the kernel.
// A bend placed outside preserves the whole web. Material Inside at 90°
// consumes one outer radius. The rear wall unfolds toward negative web Y.
function drawing({m,kind,T,R,k,scale,bendCount,length,sweep,outside}){
  const out=[], groups=[];
  const allowance=(R+k*T)*sweep*Math.PI/180;
  const trim=outside?0:R+T;
  const extension=length+allowance-trim;
  const webOrigin=40*scale+(bendCount===2?extension:0);
  const totalHeight=40*scale+bendCount*extension;
  for(const sk of m.features.filter(f=>f.type==='sketch')) {
    for(const e of sk.entities){
      const outline=e.t==='rect'||kind==='outer'||kind==='corner';
      const layer=outline?'OUTLINE':'HOLES';
      const g=[], push=(type,obj)=>g.push({type,layer,...obj});
      function project([x,y]){
        if(sk.plane.ref!=='Front')return [x,y+webOrigin];
        const alongWall=y-(R+T);
        return [x,kind==='channel'?length-alongWall:webOrigin-trim+allowance+alongWall];
      }
      const line=(a,b)=>push('LINE',{a:project(a),b:project(b)});
      const poly=pts=>pts.forEach((a,i)=>line(a,pts[(i+1)%pts.length]));
      const arc=(x,y,r,a0,a1)=>push('ARC',{c:project([x,y]),r,a0,a1});
      const {x,w,x1,y1,x2,y2,cx,cy,r,a0,a1}=e;
      switch(e.t){
        case 'rect':{
          const bottom=-webOrigin,top=totalHeight-webOrigin;
          poly([[x,bottom],[x+w,bottom],[x+w,top],[x,top]]);break;
        }
        case 'polyline':poly(e.pts);break;
        case 'line':line([x1,y1],[x2,y2]);break;
        case 'circle':push('CIRCLE',{c:project([cx,cy]),r});break;
        case 'arc':arc(cx,cy,r,a0,a1);break;
        case 'slot':
          assert.equal(y1,y2);arc(x1,y1,w/2,90,270);arc(x2,y2,w/2,270,90);
          for(const dy of [-w/2,w/2])line([x1,y1+dy],[x2,y2+dy]);break;
        default:throw Error('Unhandled sketch entity '+e.t);
      }
      if(layer==='HOLES')groups.push(g);
      out.push(...g);
    }
  }
  if(kind==='outer'){
    const min=[0,1].map(i=>Math.min(...out.map(e=>e.a[i])));
    for(const e of out)for(const q of [e.a,e.b])q.forEach((x,i)=>q[i]=x-min[i]);
  }
  if(kind==='arc')groups.splice(0,groups.length,groups.flat());
  return {out,groups};
}

function walls(text,{groups,out},bent){
  // Traverse face -> bound -> loop -> oriented edge -> edge; the other
  // incident face describes the wall. No Exchange, mesh, or flat data used.
  const records=new Map(), faces=[], incident=new Map();
  for(const r of text.matchAll(/#(\d+)\s*=\s*(\w+)\s*\(([^;]*)\)\s*;/g)){
    records.set(+r[1],{t:r[2],refs:Array.from(r[3].matchAll(/#(\d+)/g),a=>+a[1])});
  }
  const get=i=>{const rec=records.get(i);if(!rec)throw Error('No STEP record #'+i);return rec;};
  for(const [id,r] of records){
    if(r.t!=='ADVANCED_FACE')continue;
    const surface=get(r.refs.at(-1)).t;
    const loops=r.refs.slice(0,-1).map(b=>get(get(b).refs[0]).refs.map(o=>get(o).refs[0]));
    for(const edge of loops.flat()){
      if(!incident.has(edge))incident.set(edge,[]);
      incident.get(edge).push({id,surface});
    }
    faces.push({id,surface,loops});
  }
  const count=(a,t)=>a.filter(v=>v===t).length;
  const key=arr=>count(arr,'PLANE')+'P/'+count(arr,'CYLINDRICAL_SURFACE')+'C';
  const expected=g=>key(g.map(e=>e.type==='LINE'?'PLANE':'CYLINDRICAL_SURFACE'));
  const wallKey=(l,id)=>{
    const walls=new Map();
    for(const edge of l){
      const cnt=incident.get(edge);
      assert.equal(cnt.length,2,'STEP edge #'+edge+' lacks a second face');
      for(const a of cnt)if(a.id!==id)walls.set(a.id,a.surface);
    }
    assert.ok([...walls.values()].every(s=>['PLANE','CYLINDRICAL_SURFACE'].includes(s)));
    return key([...walls.values()]);
  };
  const holes=[],shells=[];
  for(const {id,surface,loops} of faces){
    if(surface!=='PLANE')continue;
    // Both fixture writers put the outer loop first, even when all bounds
    // in the file are FACE_BOUND. Verify on both skins of the fixture.
    for(const l of loops.slice(1))holes.push(wallKey(l,id));
    if(!bent)shells.push(wallKey(loops[0],id));
  }
  const want=groups.flatMap(g=>[expected(g),expected(g)]).sort();
  assert.deepEqual(holes.sort(),want,'STEP opening walls '+holes+' expected '+want);
  const outside=expected(out.filter(e=>e.layer==='OUTLINE'));
  if(!bent)assert.ok(count(shells,outside)>=2,'STEP outside walls expected '+outside+' twice');
  return {holes,outline:bent?'bent':outside};
}
module.exports={make,drawing,walls};

