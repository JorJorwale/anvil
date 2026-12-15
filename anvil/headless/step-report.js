'use strict';
const fs=require('fs'), path=require('path');
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const num=v=>Number.isFinite(v)?String(+v.toFixed(6)):'';
function token(v) {
  return String(v||'part').normalize('NFKC').replace(/[^a-zA-Z0-9_.-]+/g,'-').slice(0,50);
}
function fileStem(row) {
  const radii=[...new Set(row.bends.map(b=>num(b.R)))].join('_');
  return [row.id,token(row.product),token(row.material),'T'+num(row.thickness),radii?'R'+radii:'plate',row.units,'Q'+row.qty].join('-');
}
function csvLine(values) {
  return values.map(v=>{
    const s=String(v??'');
    const safe=typeof v==='string' && /^\s*[=+@-]/.test(s)?"'"+s:s;
    return '"'+safe.replace(/"/g,'""')+'"';
  }).join(',');
}
function svg(entities,size,title) {
  const [w,h]=size, pad=Math.max(w,h)*.04, weight=pad/12;
  const fmt=p=>p.map(num).join(' ');
  const items=entities.map(e=>{
    const dash=e.layer.startsWith('BEND')?' stroke="#666" stroke-dasharray="'+
      (e.layer==='BEND_UP'?'7 3':'2 3').split(' ').map(x=>x*weight).join(' ')+'"':'';
    if(e.type==='LINE') return '<path d="M'+fmt(e.a)+' L'+fmt(e.b)+'"'+dash+'/>';
    if(e.type==='CIRCLE') return '<circle cx="'+num(e.c[0])+'" cy="'+num(e.c[1])+'" r="'+num(e.r)+'"/>';
    const end=a=>fmt([e.c[0]+e.r*Math.cos(a*Math.PI/180),e.c[1]+e.r*Math.sin(a*Math.PI/180)]);
    return '<path d="M'+end(e.a0)+' A'+num(e.r)+' '+num(e.r)+' 0 '+(((e.a1-e.a0+360)%360)>180?1:0)+' 1 '+end(e.a1)+'"/>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[-pad,-pad,w+2*pad,h+2*pad].join(' ')+
    '"><title>'+esc(title)+'</title><g transform="translate(0 '+h+') scale(1 -1)" stroke="#111" stroke-width="'+
    weight+'" fill="none" stroke-linecap="round">'+items.join('')+'</g></svg>';
}
function write(folder,name,s) {
  fs.writeFileSync(path.join(folder,name),s,{encoding:'utf8',flag:'wx'});
}
function savePart(folder,row,dx) {
  const stem=fileStem(row);
  const preview=stem+'.svg', dxf=stem+'.dxf';
  write(folder,preview,svg(dx.entities,dx.size,row.product));
  write(folder,dxf,dx.text);
  Object.assign(row,{preview,dxf,counts:dx.counts,size:dx.size,gap:dx.gap,...dx.metrics});
}
function summary(report) {
  const out=new Map();
  for(const r of report.rows.filter(x=>x.dxf)) {
    const key=JSON.stringify([r.material,r.units,r.thickness]);
    if(!out.has(key)) out.set(key,{material:r.material,units:r.units,thickness:r.thickness,pieces:0,netArea:0,cutLength:0});
    const g=out.get(key);
    g.pieces+=r.qty; g.netArea+=r.netArea*r.qty; g.cutLength+=r.cutLength*r.qty;
  }
  return Array.from(out.values());
}
function html(r) {
  const good=r.rows.filter(x=>x.dxf), review=r.rows.filter(x=>x.reason), inspected=r.rows.filter(x=>x.inspected);
  const method=r.options.inspect?'Geometry inventory':r.options.plan?'Per-part bend plan':r.options.method==='steel'?'Steel MIB = (0.71 × thickness + 1.57 × inside radius) × sweep / 90':'K-factor '+num(r.options.k);
  const part=x=>`<article><header><b>${x.id} &nbsp; ${esc(x.product)}</b><strong>Qty ${x.qty??'?'}</strong></header>
    <small>${esc(x.source)} · ${esc(x.body)} · ${esc(x.material)}</small>
    ${x.dxf?`<div class="grid"><a href="${x.preview}"><img alt="Blank" src="${x.preview}"></a>
    <div><h3>${x.size.map(num).join(' × ')} ${x.units}</h3>
    <p>${x.method==='steel'?'Steel MIB':'K = '+num(x.k)} · Thickness ${num(x.thickness)} · ${x.measurements.holes} internal profiles · ${x.bends.length} bends</p>
    <p>Net area ${num(x.netArea)} ${x.units}² · Cut length ${num(x.cutLength)} ${x.units}</p>
    <p>Flat mesh vs. corrected volume ${num(100*x.measurements.relativeError)}%</p>
    <p>Fixed point in model coordinates (${x.fixed.map(num).join(', ')})</p>
    <a href="${x.dxf}" download>DXF ↓</a> &nbsp; <a href="${x.preview}">Preview</a></div></div>
    ${x.bends.length?'<table><tr><th>Bend</th><th>Sweep</th><th>Inside R</th><th>Allowance</th><th>BD (mold lines)</th><th>BD (Anvil)</th></tr>'+
      x.bends.map((b,i)=>'<tr><td>'+(i+1)+' '+(b.up?'up':'down')+'</td><td>'+num(b.angle)+'°</td><td>'+num(b.R)+'</td><td>'+num(b.ba)+'</td><td>'+num(b.moldDeduction)+'</td><td>'+num(b.bd)+'</td></tr>').join('')+'</table>':''}`:
    x.inspected?'<p>Thickness '+num(x.thickness)+' '+x.units+' · '+x.holes+' internal profiles · '+x.radii.length+' bends · Inside radii '+(x.radii.map(num).join(', ')||'—')+'</p>':
    '<p class="warn">'+esc(x.reason)+'</p>'}</article>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Anvil · STEP batch</title><style>
  body{margin:3em auto;padding:0 4%;max-width:970px;font:16px/1.5 system-ui;color:#172632;background:#f3f5f6}
  h1{letter-spacing:-.04em;font-size:2.3em;margin:0}h2{margin:1.6em 0 .5em}h3{font-size:1.4em;margin:0}
  article,section{background:white;padding:1.4em;border:1px solid #d4dde1;border-radius:.55em;margin-bottom:1em;break-inside:avoid}
  header,.grid{display:flex;justify-content:space-between;align-items:center;gap:1em;flex-wrap:wrap}
  .grid{margin:1.5em 0}.grid>*{flex:1 1 260px}img{width:100%;height:220px}
  small{color:#506471}a,strong{color:#006263}b{font-size:1.2em}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  td,th{padding:.45em;text-align:right;border-bottom:1px solid #dee5e7}td:first-child,th:first-child{text-align:left}
  .warn{color:#873507}p,header,small{overflow-wrap:anywhere}@media print{body{background:white;font-size:10pt;margin:0}article{border:0}}
  </style><main><strong>ANVIL &nbsp; / &nbsp; STEP BATCH</strong><h1>Flat pattern review</h1>
  <p>${r.files.length} inputs · ${good.length} DXFs · ${review.length} held for review</p>
  <section><b>${method}</b><p>Radii and thickness come from STEP geometry. Confirm tooling, stock, fixed side and dimensions before release. Quantities count placements. Net area excludes nesting waste. For sweeps over 90°, mold-line deductions use virtual sharps, Anvil deductions use outside tangencies.</p>
  <p>${r.options.inspect?'All items start on hold. Assign material and method in <a href="plan.json">plan.json</a> before export.':r.options.marks?'Long dash = BEND_UP, short dash = BEND_DOWN. Mark only.':'Cut-only DXFs. Bend marks omitted.'} OUTLINE and HOLES are cutting layers.</p>
  <a href="parts.csv">Parts CSV</a> · <a href="bends.csv">Bends CSV</a> · <a href="materials.csv">Materials CSV</a> · <a href="job.json">Job data</a></section>
  ${review.length?'<h2>Held for review</h2>'+review.map(part).join(''):''}
  ${inspected.length?'<h2>Inspected products</h2>'+inspected.map(part).join(''):''}
  ${good.length?'<h2>Developed parts</h2>'+good.map(part).join(''):''}</main></html>`;
}
function saveReport(folder,r) {
  r.materials=summary(r);
  const csv=(name,rows)=>write(folder,name,'\ufeff'+rows.map(csvLine).join('\r\n')+'\r\n');
  csv('parts.csv',[['ID','Source','Product','Body','Qty','Material','Units','Thickness','Width','Height','Internal loops','Bends','DXF net area','DXF cut length','DXF','Hold reason'],
    ...r.rows.map(x=>[x.id,x.source,x.product,x.body,x.qty,x.material,x.units,x.thickness,...(x.size||['','']),x.measurements?.holes??x.holes,x.bends?.length??x.radii?.length,x.netArea,x.cutLength,x.dxf,x.reason])]);
  csv('bends.csv',[['ID','Units','Thickness','Bend','Direction','Sweep deg','Inside radius','Allowance','Outside setback','Mold line deduction','Anvil deduction','Mark X1','Mark Y1','Mark X2','Mark Y2','Method','K','Fixed X','Fixed Y','Fixed Z'],
    ...r.rows.flatMap(x=>x.dxf?x.bends.map((b,i)=>[x.id,x.units,x.thickness,i+1,b.up?'UP':'DOWN',b.angle,b.R,b.ba,b.setback,b.moldDeduction,b.bd,...b.a,...b.b,x.method,x.k,...x.fixed]):[])]);
  csv('materials.csv',[['Material','Units','Thickness','Pieces','DXF net area (units squared)','DXF cut length'],...r.materials.map(x=>[x.material,x.units,x.thickness,x.pieces,x.netArea,x.cutLength])]);
  write(folder,'job.json',JSON.stringify(r,null,2)+'\n');
  write(folder,'index.html',html(r));
}
module.exports={savePart,saveReport,summary};
