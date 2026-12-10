const {Stock}=require('../js/stock.js');
const s=new Stock([0,0,0],[100,60,30],0.4), up=[0,0,1], t={type:'flat',r:6,L:40};
const meshes=new Map(); const upd=()=>{ for(const k of [...s.dirty]){ s.dirty.delete(k); const [a,b,c]=k.split(',').map(Number); const m=s.mesh(a,b,c); if(m) meshes.set(k,m); else meshes.delete(k);} };
const sig=()=>{ let tri=0, sx=0; for(const m of meshes.values()){ tri+=m.idx.length/3; for(let i=0;i<m.pos.length;i++) sx+=m.pos[i]; } return tri+' '+sx.toFixed(1); };
const full=()=>{ const st=new Map(); for(let a=0;a<s.nc[0];a++)for(let b=0;b<s.nc[1];b++)for(let c=0;c<s.nc[2];c++){const m=s.mesh(a,b,c); if(m) st.set(a+','+b+','+c,m);} let tri=0,sx=0; for(const m of st.values()){tri+=m.idx.length/3; for(let i=0;i<m.pos.length;i++) sx+=m.pos[i];} return tri+' '+sx.toFixed(1); };
upd();
// cuts ending exactly on chunk boundaries (CH=32 * 0.4 = 12.8 mm)
s.cut([-10,12.8-6+2*0.4,25],[110,12.8-6+2*0.4,25],up,t,1); upd(); let fails = 0; const chk = (tag) => { const a = sig(), b = full(); if (a !== b) { fails++; console.log('FAIL ' + tag + ': incremental mesh ' + a + ' differs from full remesh ' + b); } };
console.log('after cut 1   incremental', sig(), ' full', full()); chk('cut 1');
process.on('exit', () => { chk('restore'); console.log(fails ? fails + ' FAILED' : 'all passed'); if (fails) process.exitCode = 1; });
const sn=s.snapshot();
s.cut([25.6-0.8,-10,20],[25.6-0.8,70,20],up,t,2); s.cut([60,30,40],[60,30,5],up,{type:'cone',r:4,L:50,tan:1.664},3); upd(); console.log('after cut 2,3 incremental', sig(), ' full', full());
let t0=Date.now(); s.restore(sn); const nd=s.dirty.size; upd(); console.log('restored      incremental', sig(), ' full', full(), ' chunks remeshed', nd, 'of', s.nc[0]*s.nc[1]*s.nc[2], Date.now()-t0,'ms');
