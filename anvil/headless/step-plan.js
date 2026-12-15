'use strict';
// Bind decisions to file bytes, product definition, units, quantity and body.
// Never match a part by display name alone.
const fs=require('fs'), path=require('path');
const {validateOptions}=require('./step-parts');
function identity(job,row) {
  return {sha256:job.files[row.input-1].sha256,source:row.source,doc:row.doc,index:row.index,
    product:row.product,body:row.body,units:row.units,qty:row.qty};
}
function key(v) {
  return JSON.stringify([v.sha256,v.source,v.doc,v.index,v.product,v.body,v.units,v.qty]);
}
function write(folder,job) {
  const items=job.rows.filter(r=>r.inspected).map(r=>({
    ...identity(job,r), thickness:r.thickness, radii:r.radii, material:'',method:'hold',k:null
  }));
  fs.writeFileSync(path.join(folder,'plan.json'),JSON.stringify({version:1,items},null,2)+'\n',{flag:'wx'});
}
function read(file) {
  const data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\ufeff/,''));
  if(data?.version!==1||!Array.isArray(data.items))throw Error('Expected a version 1 plan.json');
  const map=new Map();
  for(const item of data.items) {
    const id=key(item);
    if(map.has(id))throw Error('Duplicate plan entry for '+item.product);
    if(!['mm','in'].includes(item.units)||!Number.isInteger(item.index)||
        !Number.isFinite(item.thickness)||item.thickness<=0||!Array.isArray(item.radii)||
        !item.radii.every(r=>Number.isFinite(r)&&r>=0)) throw Error('Invalid plan geometry for '+item.product);
    if(item.method!=='hold') {
      validateOptions(item);
      if(typeof item.material!=='string'||!item.material.trim()||item.material.length>80)
        throw Error('Specify the material for '+item.product);
    }
    map.set(id,item);
  }
  return map;
}
function match(plan,job,row) {
  const id=key(identity(job,row)), item=plan.get(id);
  if(!item)throw Error('No matching plan entry. Check file revision, units and product identity');
  if(item.used)throw Error('Repeated plan entry. Check for duplicate inputs');
  item.used=true;
  if(item.method==='hold')throw Error('Held by plan');
  return item;
}
function confirm(item,built) {
  const radii=built.bends.map(b=>b.R).sort((a,b)=>a-b);
  const tol=item.units==='mm'?1e-4:1e-4/25.4;
  if(Math.abs(item.thickness-built.thickness)>tol)throw Error('Measured thickness differs from the plan');
  if(radii.length!==item.radii.length||radii.some((v,i)=>Math.abs(v-item.radii[i])>tol))
    throw Error('Measured bend radii differ from the plan');
}
module.exports={write,read,match,confirm};
