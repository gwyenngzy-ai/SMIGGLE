const mv=document.getElementById('gear');

/* ---- camera framing: keeps every moving part in view ---- */
// bounding boxes (metres) of all parts at rest and over each full animation
const FR={rest:{min:[-.021,0,-.092],max:[.021,.195,.092]},
 'Animation 01':{min:[-.021,0,-.333],max:[.021,.195,.092]},
 'Animation 02':{min:[-.171,0,-.092],max:[.255,.195,.092]}};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function frame(name,th,ph,margin){            // box centre + distance that fits it at this viewing angle
  const f=FR[name],lo=f.min.map(v=>v-.012),hi=f.max.map(v=>v+.012),c=lo.map((v,i)=>(v+hi[i])/2);
  const dir=[Math.sin(ph)*Math.sin(th),Math.cos(ph),Math.sin(ph)*Math.cos(th)],right=[Math.cos(th),0,-Math.sin(th)];
  const up=[dir[1]*right[2]-dir[2]*right[1],dir[2]*right[0]-dir[0]*right[2],dir[0]*right[1]-dir[1]*right[0]];
  const tv=Math.tan(mv.getFieldOfView()*Math.PI/360),tu=tv*Math.max(.3,mv.clientWidth/mv.clientHeight);
  let D=0;
  for(const x of[lo[0],hi[0]])for(const y of[lo[1],hi[1]])for(const z of[lo[2],hi[2]]){
    const p=[x-c[0],y-c[1],z-c[2]],d=dot(p,dir);
    D=Math.max(D,d+Math.abs(dot(p,right))/tu,d+Math.abs(dot(p,up))/tv);
  }
  return{c,D:D*margin};
}
let wide='Animation 01',blend=0,goal=0,dragging=false,raf=0,last=0,ang=null;
const ease=t=>t*t*(3-2*t);
function apply(){
  let o=mv.getCameraOrbit();
  if(ang){ if(Math.abs(o.theta-ang.theta)+Math.abs(o.phi-ang.phi)<.02) ang=null; else o=ang }
  const a=frame('rest',o.theta,o.phi,1.06),b=frame(wide,o.theta,o.phi,1.12),e=ease(blend);
  const c=a.c.map((v,i)=>v+(b.c[i]-v)*e);
  mv.cameraTarget=`${c[0]}m ${c[1]}m ${c[2]}m`;
  mv.cameraOrbit=`${o.theta}rad ${o.phi}rad ${a.D+(b.D-a.D)*e}m`;
}
function tick(ts){
  const dt=Math.min(.05,(ts-last)/1000||0);last=ts;
  const sp=dt/(goal?2.6:1.6);                      // slow zoom-out, a bit quicker return
  blend=goal?Math.min(1,blend+sp):Math.max(0,blend-sp);
  if(!dragging)apply();
  raf=(blend!==goal||goal)?requestAnimationFrame(tick):0;
}
function setZoom(g){goal=g;if(!raf){last=performance.now();raf=requestAnimationFrame(tick)}}
mv.addEventListener('pointerdown',()=>{dragging=true;ang=null});
addEventListener('pointerup',()=>dragging=false);
mv.addEventListener('load',apply);
addEventListener('resize',()=>{if(!raf)apply()});

/* ---- hide shadows / ambient occlusion while an animation plays ---- */
const HIDE_GROUND_SHADOW=true;   // soft shadow on the "floor" under the product
const HIDE_BAKED_AO=true;        // baked ambient-occlusion shading inside the materials
let shRaf=0, aoRaf=0, aoOff=false;

function setShadow(v){mv.shadowIntensity=v;mv.setAttribute('shadow-intensity',v)}
function fadeShadow(to,ms){
  cancelAnimationFrame(shRaf);
  const from=parseFloat(mv.getAttribute('shadow-intensity'))||0,t0=performance.now();
  const step=now=>{const k=Math.min(1,(now-t0)/ms);setShadow(from+(to-from)*k);if(k<1)shRaf=requestAnimationFrame(step)};
  step(t0);
}

/* internal three.js scene (model-viewer keeps it under a Symbol) */
const getScene=()=>{const sym=Object.getOwnPropertySymbols(mv).find(x=>x.description==='scene');return sym&&mv[sym]};
function aoMaterials(){
  const out=new Set(),scene=getScene();
  scene?.traverse(o=>{if(o.isMesh)[].concat(o.material).forEach(m=>m&&out.add(m))});
  return [...out];
}
function setAOIntensity(k){                         // k: 1 = original, 0 = no AO
  aoMaterials().forEach(m=>{
    if(!m.aoMap&&m.userData._ao===undefined)return;
    if(m.userData._ao===undefined)m.userData._ao=m.aoMapIntensity??1;
    m.aoMapIntensity=m.userData._ao*k;
  });
  getScene()?.queueRender?.();
}
function fadeAO(off,ms){
  cancelAnimationFrame(aoRaf);
  const from=off?1:0,to=off?0:1,t0=performance.now();
  const step=now=>{const t=Math.min(1,(now-t0)/ms);setAOIntensity(from+(to-from)*t);if(t<1)aoRaf=requestAnimationFrame(step)};
  step(t0);
}

/* backup: strip the occlusion texture through the public API */
const aoBackup=new Map();
function stripAOTexture(off){
  try{(mv.model?.materials||[]).forEach(m=>{
    const t=m.occlusionTexture;if(!t)return;
    if(off){if(!aoBackup.has(m))aoBackup.set(m,t.texture);t.setTexture(null)}
    else if(aoBackup.has(m)){t.setTexture(aoBackup.get(m));aoBackup.delete(m)}
  })}catch(e){console.warn('AO toggle failed',e)}
}

function hideShadows(hide){
  aoOff=hide;
  if(HIDE_GROUND_SHADOW)fadeShadow(hide?0:1,800);
  if(HIDE_BAKED_AO){
    fadeAO(hide,800);
    if(hide)setTimeout(()=>{if(aoOff)stripAOTexture(true)},850);   // fully remove texture after fade-out
    else stripAOTexture(false);                                    // restore before fading back in
  }
}

/* ---- animations ---- */
const btns={'Animation 01':document.getElementById('a1'),'Animation 02':document.getElementById('a2')};
const PLAY='<path d="M3 1l12 7-12 7z"/>',PAUSE='<path d="M3 1h4v14H3zM9 1h4v14H9z"/>';
let current=null;
function setIcon(name,playing){const b=btns[name];b.classList.toggle('on',playing);b.querySelector('svg').innerHTML=playing?PAUSE:PLAY}
function resetAll(){Object.keys(btns).forEach(n=>setIcon(n,false));current=null}
async function toggle(name){
  if(current===name){mv.pause();resetAll();return}     // pause (stays zoomed out)
  resetAll();
  mv.pause();
  mv.animationName=name;
  await mv.updateComplete;                              // avoid looping restart
  mv.currentTime=0;
  mv.play({repetitions:1});
  current=name;setIcon(name,true);
  wide=name;setZoom(1); hideShadows(true);                                 // slowly zoom out
}
btns['Animation 01'].onclick=()=>toggle('Animation 01');
btns['Animation 02'].onclick=()=>toggle('Animation 02');
mv.addEventListener('finished',()=>{mv.pause();mv.currentTime=0;resetAll();setZoom(0);hideShadows(false)});  // zoom back in

function pick(box,fn){box.addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;
  box.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===b));fn(b)})}
pick(document.getElementById('colours'),async b=>{
  mv.variantName=b.dataset.v;
  await mv.updateComplete;
  if(aoOff){setAOIntensity(0);stripAOTexture(true)}   // keep AO off for the new variant
});
pick(document.getElementById('views'),b=>{const[t,p]=b.dataset.o.split(' ').map(v=>v*Math.PI/180);ang={theta:t,phi:p};apply();if(!raf)ang=null});
document.querySelector('#views .chip[data-o="-88.57 86.98"]').classList.add('on');   // Front = initial camera

let n=0;const t=document.getElementById('toast');
document.getElementById('add').onclick=()=>{document.getElementById('count').textContent=++n;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),1800)};

mv.addEventListener('progress',e=>{const bar=mv.querySelector('.progress-bar');mv.querySelector('.update-bar').style.width=e.detail.totalProgress*100+'%';bar.classList.toggle('hide',e.detail.totalProgress===1)});

/* ---- show / hide hotspots ---- */
const hsBtn=document.getElementById('hs-toggle');
hsBtn.onclick=()=>{
  const hidden=mv.classList.toggle('no-hotspots');
  hsBtn.textContent=hidden?'Show hotspot':'Hide hotspot';
  hsBtn.classList.toggle('on',!hidden);
  hsBtn.setAttribute('aria-pressed',String(!hidden));
};
