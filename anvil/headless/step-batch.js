'use strict';
// A local-only, headless STEP workflow. Every output directory must be new.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Worker, isMainThread, parentPort } = require('worker_threads');
const planIO=require('./step-plan');
const parts = require('./step-parts'), checks = require('./step-check'), report = require('./step-report');
const usage = `node anvil/headless/step-batch.js --out NEW_FOLDER (--steel | --k NUMBER | --inspect | --plan plan.json)
    [--material NAME] [--units auto|in|mm] [--marks] [--timeout SECONDS] FILE.step ...
Use --inspect for a mixed job, edit the generated plan.json, then use --plan.
For a single material, --steel selects steel MIB. --k accepts 0 to 1.
Cut only by default. --marks adds BEND_UP and BEND_DOWN. Review index.html before use.
Exit 0 all developed, 1 some held for review, 2 invalid job or output error.`;

function parse(args) {
  const o={units:'auto',marks:false,timeout:120}, files=[], seen=new Set();
  for(let i=0;i<args.length;i++) {
    const key=args[i];
    if(!key.startsWith('--')) { files.push(key); continue; }
    if(seen.has(key)) throw Error('Repeated option '+key);
    seen.add(key);
    if(key==='--marks') o.marks=true;
    else if(key==='--inspect') o.inspect=true;
    else if(key==='--steel') o.method='steel';
    else {
      const value=args[++i];
      if(!value || value.startsWith('--') || !value.trim()) throw Error('Missing value for '+key);
      if(key==='--k') {o.k=Number(value); o.method='k';}
      else if(['--material','--out','--units','--plan'].includes(key)) o[key.slice(2)]=value;
      else if(key==='--timeout') o.timeout=Number(value);
      else throw Error('Unknown option '+key);
    }
  }
  if(!files.length || !o.out) throw Error(usage);
  if(['--steel','--k','--inspect','--plan'].filter(k=>seen.has(k)).length!==1)
    throw Error('Choose exactly one method, --inspect or --plan');
  if(!Number.isInteger(o.timeout)||o.timeout<1||o.timeout>3600) throw Error('Timeout must be 1 to 3600 seconds');
  if(o.material && o.method!=='k') throw Error('--material requires --k');
  if(o.inspect && o.marks) throw Error('Use --marks when exporting the job');
  if(o.method) parts.validateOptions(o);
  o.material=o.material||(o.method==='steel'?'Steel':'Unspecified');
  const out=o.out;
  delete o.out;
  return {options:o,files,out};
}

// Reject remote paths and links before opening any data files. For the shop PC
// use the local system volume only. Do not walk input folders.
function local(name,output=false,plan=false) {
  if (/^[\\/]{2}/.test(name) || (process.platform==='win32' && /^[a-z]:[^\\/]/i.test(name)))
    throw Error('Use a local file path');
  const f=path.resolve(name), root=path.parse(f).root;
  if(process.platform==='win32' && (root.toUpperCase()!=='C:\\' || f.slice(root.length).includes(':')))
    throw Error('Use the local C: volume');
  const elements=f.slice(root.length).split(path.sep);
  let p=root;
  for(const s of elements.slice(0,output?-1:undefined)) {
    if(/^OneDrive(?: - .+)?$/i.test(s)) throw Error('Use a local copy outside OneDrive');
    p=path.join(p,s);
    if(fs.lstatSync(p).isSymbolicLink()) throw Error('Linked paths are not accepted');
  }
  if(!output && (!(plan?/\.json$/i:/\.(?:stp|step|p21)$/i).test(f)||!fs.lstatSync(f).isFile()))
    throw Error(plan?'Use a JSON plan':'Use a STEP file');
  return f;
}

function execute(g, job) {
  if(job.op==='read') {
    const bytes=fs.readFileSync(job.file);
    const r=g.Exchange.importFile(path.basename(job.file),bytes,{units:job.options.units,assembly:true});
    const rows=parts.inventory(r);
    if(!rows.length) throw Error('No STEP products');
    return {rows,solids:r.solids,file:r.file,units:r.units,stats:r.stats,warnings:r.warnings||[],
      sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
  }
  if(job.op==='inspect') return parts.inspect(g.Kernel,g.Exchange,job.result,0);
  const {flat,fixed,thickness,measurements}=parts.develop(g.Kernel,g.Exchange,job.result,0,job.options);
  const dx=checks.exportFlat(g.Kernel,flat,job.result.units,job.options.marks);
  measurements.circles=require('./step-circles').verify(job.result.solids[0],thickness,dx.entities,job.result.units);
  // Report both outside dimension references. Above 90 degrees Anvil uses
  // outside tangency, whereas shop mold-line dimensions use virtual sharps.
  const bends=flat.bends.map(({angle,R,ba,bd,up,a,b})=>{
    const setback=(R+thickness)*Math.tan(angle*Math.PI/360);
    const relative=p=>p.map((v,i)=>v-flat.bbox.min[i]);
    return {angle,R,ba,bd,up,a:relative(a),b:relative(b),setback,moldDeduction:2*setback-ba};
  });
  return {fixed,thickness,measurements,bends,dx};
}

if(!isMainThread) {
  const engine=require('./load').load({});
  parentPort.on('message',job=>{
    try { parentPort.postMessage({value:execute(engine,job)}); }
    catch(e) { parentPort.postMessage({reason:e.message||String(e)}); }
  });
}

// A long operation can be stopped even while the geometry kernel is synchronous.
// Keep the unaffected products in the main process for the replacement worker.
class Runner {
  async run(job) {
    const w=this.worker || (this.worker=new Worker(__filename));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail(Error(job.op+' exceeded '+job.options.timeout+' s')),1000*job.options.timeout);
      const done=()=>{clearTimeout(timer);w.off('message',message);w.off('error',fail);w.off('exit',exit);};
      const message=r=>{done(); if(r.reason) reject(Error(r.reason)); else resolve(r.value);};
      const fail=e=>{done();this.worker=null;w.terminate();reject(e);};
      const exit=code=>fail(Error('Geometry worker stopped ('+code+')'));
      w.once('message',message); w.once('error',fail); w.once('exit',exit);
      try { w.postMessage(job); } catch(e) { fail(e); }
    });
  }
  async close() { if(this.worker) await this.worker.terminate(); }
}

async function batch({out,options,files}) {
  const folder=local(out,true), paths=files.map(f=>local(f));
  const ids=paths.map(f=>process.platform==='win32'?f.toLowerCase():f);
  if(new Set(ids).size!==paths.length) throw Error('Duplicate input path');
  const plan=options.plan?planIO.read(local(options.plan,false,true)):null;
  if(plan) options={...options,plan:path.basename(options.plan)};
  fs.mkdirSync(folder);
  const job={options,files:[],rows:[]}, runner=new Runner();
  function add(file,fields) {
    const row={id:'P'+String(job.rows.length+1).padStart(4,'0'),source:file.name,input:file.input,material:options.material,...fields};
    job.rows.push(row);
    return row;
  }
  try {
    for(const f of paths) {
      const file={input:job.files.length+1,name:path.basename(f)};
      job.files.push(file);
      let r, start=Date.now();
      try {r=await runner.run({op:'read',file:f,options});}
      catch(e) {add(file,{product:file.name,reason:e.message});continue;}
      Object.assign(file,{sha256:r.sha256,units:r.units,stats:r.stats,warnings:r.warnings,readMs:Date.now()-start});
      for(const item of r.rows) {
        const row=add(file,{...item,units:r.units});
        if(r.warnings.length) row.reason=[row.reason,...r.warnings].filter(Boolean).join(' ');
        if(row.reason) continue;
        const result={file:r.file,units:r.units,solids:[r.solids[row.index]]};
        let built; start=Date.now();
        try {
          const item=plan?planIO.match(plan,job,row):options;
          Object.assign(row,{method:item.method,k:item.k,material:item.material});
          built=await runner.run({op:options.inspect?'inspect':'develop',result,options:{...options,method:item.method,k:item.k}});
          if(plan)planIO.confirm(item,built);
        } catch(e) {row.reason=e.message;built=null;}
        row.ms=Date.now()-start;
        if(built && options.inspect) Object.assign(row,built,{inspected:true});
        else if(built) {
          const {dx,...details}=built;
          Object.assign(row,details);
          report.savePart(folder,row,dx);
        }
      }
      console.log(file.name+' · '+r.rows.length+' definitions/bodies · '+file.readMs+' ms to read');
    }
  } finally { await runner.close(); }
  if(plan) for(const item of plan.values()) if(!item.used)
    add({name:item.source},{product:item.product,reason:'Plan entry did not match any supplied body'});
  if(options.inspect) planIO.write(folder,job);
  report.saveReport(folder,job);
  return job;
}
if(isMainThread && require.main===module) {
  const args=process.argv.slice(2);
  if(args.includes('--help')) console.log(usage);
  else (async()=>{
    const r=await batch(parse(args)), held=r.rows.filter(x=>!x.dxf&&!x.inspected);
    for(const x of held) console.log('REVIEW '+x.id+' '+x.product+' — '+x.reason);
    console.log((r.rows.length-held.length)+(r.options.inspect?' inspected, ':' DXFs, ')+held.length+' held for review');
    process.exitCode=held.length?1:0;
  })().catch(e=>{console.error(e.message);process.exitCode=2;});
}
module.exports={parse,batch,local};
