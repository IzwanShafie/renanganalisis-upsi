import {plan} from './bukti.js?v=11';
import {initCV,colour,angles,labels,measure} from './ukuran.js?v=11';
const links=[[0,11],[0,12],[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[27,31],[24,26],[26,28],[28,32]];
const joints=new Set(links.flat());
let modelPromise, lastTime=0;
async function tracker(){
  const {FilesetResolver,PoseLandmarker}=await import('./pose/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks('/pose');
  return PoseLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:'/pose/model.task'},runningMode:'VIDEO',
    numPoses:3,minPoseDetectionConfidence:0.38,minPosePresenceConfidence:0.45
  });
}
async function model(){
  if(!modelPromise)modelPromise=tracker().catch(error=>{modelPromise=null;throw error});
  return modelPromise;
}
const targets=new WeakMap();
let rotated;
function horizontal(p){
 const mid=ids=>{const a=ids.map(i=>p.body?.[i]).filter(Boolean);return a.length?[0,1].map(i=>a.reduce((s,b)=>s+b[i],0)/a.length):null};
 const s=mid([11,12]),h=mid([23,24]);
 return !!(s&&h&&Math.abs(s[0]-h[0])*(p.aspect||1)>Math.max(.02,1.15*Math.abs(s[1]-h[1])));
}
export function swimmer(list){
 const side=list.filter(horizontal);
 return side.length===1?side[0]:null;
}
export function autoSeed(all){
 let best=null,top=-1;
 for(let i=0;i<all.length;i++){
  const f=all[i],p=swimmer(f.list);
  if(!p||overlap(f.list,p))continue;
  let hits=0;
  for(const j of [-3,-2,-1,1,2,3]){
   const other=all[i+j];if(!other)continue;
   const q=swimmer(other.list);
   if(q&&choose(other.list,{...p,t:f.t},other.t))hits++;
  }
  const rank=hits*10+Math.min(1,p.size)+Object.keys(p.body).length/20;
  if(hits>=2&&rank>top){top=rank;best={i,p:{...p,t:f.t}}}
 }
 return best;
}
let zoom;
function crop(engine,image,x,y){
 const w=image.videoWidth||image.width,h=image.videoHeight||image.height;
 const left=Math.min(.42,Math.max(0,x-.29)),top=Math.min(.42,Math.max(0,y-.29));
 const c=zoom??=document.createElement('canvas');
 c.width=Math.round(600*w/Math.max(w,h));c.height=Math.round(600*h/Math.max(w,h));
 c.getContext('2d').drawImage(image,left*w,top*h,.58*w,.58*h,0,0,c.width,c.height);
 return detect(engine,c,0,c).map(p=>({...p,x:left+p.x*.58,y:top+p.y*.58,size:p.size*.58,body:Object.fromEntries(Object.entries(p.body).map(([k,[a,b]])=>[k,[left+a*.58,top+b*.58]]))}));
}
function candidates(engine,image){
  const direct=detect(engine,image,0,image);
  if(direct.some(horizontal))return direct;
  const w=image.videoWidth||image.width,h=image.videoHeight||image.height;
  const canvas=rotated??=document.createElement('canvas'),scale=Math.min(1,640/Math.max(w,h));
  canvas.width=Math.round(h*scale);canvas.height=Math.round(w*scale);
  const ctx=canvas.getContext('2d');
  for(const sign of [1,-1]){
    ctx.setTransform(1,0,0,1,canvas.width/2,canvas.height/2);
    ctx.rotate(sign*Math.PI/2);
    ctx.drawImage(image,-canvas.height/2,-canvas.width/2,canvas.height,canvas.width);
    const list=detect(engine,canvas,sign,image);
    if(list.some(horizontal))return [...list,...direct.filter(p=>list.every(q=>distance(q,p)>.06+.5*q.size))];
  }
  return direct;
}
function detect(engine,image,sign,original){
  lastTime=Math.max(lastTime+1,performance.now());
  const poses=engine.detectForVideo(image,lastTime).landmarks;
  const list=[];
  for(const pose of poses){
    const body={};
    for(const i of joints){
      const p=pose[i];
      if(p&&p.visibility>=.48&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)body[i]=sign===1?[p.y,1-p.x]:sign===-1?[1-p.y,p.x]:[p.x,p.y];
    }
    const torso=[11,12,23,24].map(i=>body[i]).filter(Boolean);
    if(torso.length<2||Object.keys(body).length<4)continue;
    const [x,y]=[0,1].map(k=>torso.reduce((s,p)=>s+p[k],0)/torso.length);
    const size=Math.max(.035,...torso.map(p=>Math.hypot(p[0]-x,p[1]-y)*2));
    list.push({aspect:(original.videoWidth||original.width)/(original.videoHeight||original.height),x,y,size,body,tone:colour(original,x,y,size)});
  }
  return list;
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function choose(list,prev,t){
  if(!prev)return list.length===1?{...list[0],t}:null;
  const dt=t-prev.t;
  if(Math.abs(dt)>.55)return null;
  const expected={x:prev.x+(prev.vx||0)*dt,y:prev.y+(prev.vy||0)*dt};
  const limit=Math.min(.115,.018+prev.size*.22+.12*Math.abs(dt));
  const near=list.filter(p=>distance(p,expected)<limit*1.4);
  if(near.length!==1)return null;
  const p=near[0];
  const ref=prev.ref||prev.tone;
  if(ref&&p.tone&&Math.hypot(...ref.map((v,i)=>v-p.tone[i]))>69)return null;
  const joints=[11,12,23,24].filter(k=>prev.body?.[k]&&p.body?.[k]);
  if(joints.length>=2&&joints.every(k=>Math.hypot(prev.body[k][0]-p.body[k][0],prev.body[k][1]-p.body[k][1])>limit*1.45))return null;
  if(distance(p,expected)>limit||p.size/prev.size<.52||p.size/prev.size>1.9)return null;
  const speed=k=>Math.max(-.32,Math.min(.32,.7*(prev['v'+k]||0)+.3*(p[k]-prev[k])/(dt||1)));
  return {...p,ref,t,vx:speed('x'),vy:speed('y')};
}
// Reconnect only after three independent observations. Never bridge a crossing.
function reconnect(list,last,t){
  const dt=t-last.t;
  if(list.length!==1||Math.abs(dt)>3.5)return null;
  const p=list[0],ratio=p.size/last.size;
  const ref=last.ref||last.tone;
  if(ratio<.72||ratio>1.38||!ref||!p.tone)return null;
  if(Math.hypot(...ref.map((x,i)=>x-p.tone[i]))>33)return null;
  const expected={x:last.x+(last.vx||0)*dt,y:last.y+(last.vy||0)*dt};
  if(distance(p,expected)>Math.min(.13,.035+.055*Math.abs(dt)))return null;
  const shared=[11,12,23,24].filter(i=>p.body[i]&&last.body[i]);
  if(shared.length<3)return null;
  const drift=shared.reduce((s,i)=>s+Math.hypot(
    (p.body[i][0]-p.x)/p.size-(last.body[i][0]-last.x)/last.size,
    (p.body[i][1]-p.y)/p.size-(last.body[i][1]-last.y)/last.size),0)/shared.length;
  if(drift>.24)return null;
  return {...p,t,ref}
}
function overlap(list,prev){
  return list.filter(p=>distance(p,prev)<.05+.55*prev.size).length>1
}
export function follow(all,i,p,direction){
  let prev=p,pending=[];
  for(let j=i+direction;all[j]&&!Object.keys(all[j].skeleton).length;j+=direction){
    const f=all[j];
    if(overlap(f.list,prev)||Math.abs(f.t-prev.t)>3.5)break;
    const match=choose(f.list,prev,f.t);
    if(match){prev=match;f.skeleton=match.body;pending=[];continue}
    if(f.list.length>1)break;
    let candidate=reconnect(f.list,prev,f.t);
    if(!candidate){pending=[];continue}
    if(pending.length){
      const last=pending.at(-1).candidate;
      if(f.t===last.t)continue;
      const step=choose(f.list,last,f.t);
      if(!step)pending=[];else candidate=step;
    }
    pending.push({f,candidate});
    if(pending.length>=3){
      for(const item of pending)item.f.skeleton=item.candidate.body;
      prev=candidate;pending=[];
    }
  }
}
// A dashed torso marker is for playback only. No synthetic joints enter analysis.
export function guide(all){
  let a=-1;
  for(let i=0;i<all.length;i++){
    if(!Object.keys(all[i].skeleton).length)continue;
    const l=all[a],r=all[i];
    if(a>=0&&i>a+1&&r.t>l.t&&r.t-l.t<=.5&&all.slice(a+1,i).every(f=>!f.list.length)){
      const keys=[11,12,23,24].filter(k=>l.skeleton[k]&&r.skeleton[k]);
      if(keys.length>=2){
        const centers=[l,r].map(f=>[0,1].map(j=>keys.reduce((s,k)=>s+f.skeleton[k][j],0)/keys.length));
        if(Math.hypot(...centers[0].map((x,j)=>x-centers[1][j]))<.095)
          for(let m=a+1;m<i;m++)all[m].guide=centers[0].map((x,j)=>x+(centers[1][j]-x)*(all[m].t-l.t)/(r.t-l.t));
      }
    }
    a=i;
  }
}
function lockError(message){return Object.assign(Error(message),{lock:true})}
function mark(canvas,body){
  const ctx=canvas.getContext('2d');
  const [x,y]=[0,1].map(k=>Object.values(body).map(p=>p[k]*(k?canvas.height:canvas.width)));
  ctx.strokeStyle='#00ffdf';ctx.lineWidth=2;
  ctx.strokeRect(Math.min(...x)-12,Math.min(...y)-12,Math.max(...x)-Math.min(...x)+24,Math.max(...y)-Math.min(...y)+24);
}
const scans=new WeakMap();
function jpeg(image){
  const canvas=document.createElement('canvas');
  let scale=1;
  for(let i=0;i<12;i++){
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',0.82).split(',')[1];
    if(data.length<=60000)return data;
    scale*=0.8;
  }
  throw Error('Saiz bingkai melebihi had.');
}
export function atTap(list,x,y){
  // Include shoulders and hips instead of requiring a tap on the torso centroid.
  const hits=list.filter(p=>{
    const radius=Math.min(.16,Math.max(.045,p.size*.62));
    return distance(p,{x,y})<=radius||[11,12,23,24].some(i=>{
      const q=p.body[i];return q&&Math.hypot(x-q[0],y-q[1])<radius*.65
    });
  });
  return hits.length===1?hits[0]:null
}
export function findSeed(all,a){
  const near=all.map((f,i)=>({f,i,dt:Math.abs(f.t-a.t)})).filter(v=>v.dt<=.5).sort((u,v)=>u.dt-v.dt);
  for(const {f,i} of near){
    if(overlap(f.list,a))continue;
    const p=choose(f.list,a,f.t);
    if(p)return {i,p};
  }
  return null;
}
export function hasTarget(file){return targets.has(file)}
export async function scan(file,notify,cues=[]){
  const {Input,BlobSource,ALL_FORMATS,CanvasSink}=await import('./pose/mediabunny.min.mjs');
  const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
  try{
    const track=await input.getPrimaryVideoTrack();
    if(!track||!await track.canDecode())throw Error('Format tidak disokong.');
    const duration=await track.computeDuration();
    if(!Number.isFinite(duration)||duration<=0)throw Error('Tempoh tidak sah.');
    const width=await track.getDisplayWidth(), height=await track.getDisplayHeight();
    const ratio=Math.min(1,720/Math.max(width,height));
    const sink=new CanvasSink(track,{width:Math.round(width*ratio),height:Math.round(height*ratio),poolSize:2,fit:'contain'});
    return await scanSource(file,notify,sink,width,height,duration,false,cues);
  }finally{input.dispose()}
}
export async function scanSource(file,notify,sink,width,height,duration,sampled=false,cues=[]){
    notify('Memuatkan penjejak badan…');
    const [engine,opencv]=await Promise.all([model(),initCV()]);
    engine.reset?.();
    const all=[], frames=[];
    const extraFrames=[];
    let detected=0;
    const best=document.createElement('canvas');
    const anchors=(targets.get(file)||[]).filter(a=>!a.auto);
    for await(const frame of sink.canvases()){
      const t=Math.max(0,frame.timestamp);
      const list=frame.canvas?candidates(engine,frame.canvas):[];
      if(frame.canvas&&!list.length&&all.length%3===0)list.push(...crop(engine,frame.canvas,.5,.5));
      all.push({t,list,skeleton:{}});
      if(all.length%8===0){
        notify('Menjejak badan · '+Math.min(95,Math.floor(t/duration*95))+'% · '+all.length+' bingkai');
        await new Promise(done=>setTimeout(done,0));
      }
    }
    if(!all.length||all.at(-1).t<duration-1)throw Error('Video tidak lengkap.');
    const seeds=anchors.map(a=>findSeed(all,a)).filter(Boolean).sort((a,b)=>a.i-b.i);
    if(anchors.length&&!seeds.length)throw lockError('Pilihan perenang tidak sepadan dengan bingkai video.');
    if(!seeds.length){
      const seed=autoSeed(all);if(!seed)throw lockError('Jejak automatik belum stabil. Cuba pilih dada perenang atau teruskan tanpa jejak jika hanya seorang perenang kelihatan.');seeds.push(seed);
    }
    for(const {i,p} of seeds){
      all[i].skeleton=p.body;
      for(const direction of [-1,1])follow(all,i,p,direction);
    }
    guide(all);
    for(const frame of all)delete frame.list;
    const motion=measure(all,width,height,opencv);
    const {main,extra}=plan(all.filter(f=>Object.keys(f.skeleton).length),duration,cues,motion.strokes);
    scans.set(file,all);
    let index=0;
    for await(const frame of sink.canvases()){
      const f=all[index++];
      if(!f||Math.abs(Math.max(0,frame.timestamp)-f.t)>.002)throw lockError('Bingkai tidak sepadan. Cuba video lain.');
      if(!frame.canvas)continue;
      const {t,skeleton}=f;
      const visible=Object.keys(skeleton).length;
      if(!visible)continue;
      detected++;
      if(!main.has(f)&&!extra.has(f))continue;
      best.width=frame.canvas.width;best.height=frame.canvas.height;
      best.getContext('2d').drawImage(frame.canvas,0,0);
      mark(best,skeleton);
      const batch=main.has(f)?frames:extraFrames;
      batch.push({time:+t.toFixed(3),data:jpeg(best),deg:f.deg});
    }
    if(index!==all.length)throw lockError('Imbasan kedua tidak lengkap. Cuba semula.');
    if(frames.length<2)throw lockError('Jejak terlalu singkat. Pilih semula perenang yang sama pada bahagian lain video.');
    return {frames,extraFrames,duration,decoded:all.length,detected,motion,sampled};

}
export function controls(video,file){
  const wrap=document.createElement('div');
  wrap.className='trackView';
  video.before(wrap);
  wrap.append(video);
  const layer=document.createElement('canvas');
  wrap.append(layer);
  const panel=document.createElement('div');
  panel.innerHTML='<div class="actions"><button type="button" class="soft" aria-pressed="false">Jejak badan</button><button type="button" class="soft">−0.1 s</button><button type="button" class="soft">+0.1 s</button><button class="soft" type="button">Pilih perenang</button><button class="soft" type="button">Set semula jejak</button></div><p class="muted" role="status"></p>';
  wrap.after(panel);
  const [toggle,back,next,pick,reset]=panel.querySelectorAll('button');
  const note=panel.querySelector('p');const values=document.createElement('output');panel.append(values);
  const ctx=layer.getContext('2d');
  let tried=false,active=false,engine,raf,previous=-1;
  const getFile=()=>typeof file==='function'?file():file;

  let prev=null,blocked=false,pending=[];
  function cancelPick(){layer.style.pointerEvents='none';pick.textContent='Pilih perenang'}
  pick.onclick=async()=>{
    if(layer.style.pointerEvents==='auto'){cancelPick();note.textContent='';return}
    if(!getFile()||video.readyState<2||video.srcObject)return;
    video.pause();
    if(!active)await toggle.onclick();
    if(!active)return;
    layer.style.pointerEvents='auto';pick.textContent='Batal pilihan';
    note.textContent='Sentuh dada perenang yang sama. Untuk orang lain, set semula jejak dahulu.';
  };
  reset.onclick=()=>{
    targets.delete(getFile());scans.delete(getFile());off();
    note.textContent='Jejak dikosongkan. Pilih perenang semula. Markah sedia ada kekal sehingga analisis baharu.';
  };
  let request=0;
  function seek(t){
    return new Promise(done=>{
      const end=()=>{clearTimeout(timer);video.removeEventListener('seeked',end);done()};
      const timer=setTimeout(end,1100);
      video.addEventListener('seeked',end);
      video.currentTime=t;
    });
  }
  layer.onclick=async e=>{
    const box=layer.getBoundingClientRect(),scale=Math.min(box.width/video.videoWidth,box.height/video.videoHeight);
    const x=.5+(e.clientX-box.left-box.width/2)/(scale*video.videoWidth);
    const y=.5+(e.clientY-box.top-box.height/2)/(scale*video.videoHeight);
    if(!(x>=0&&x<=1&&y>=0&&y<=1)){note.textContent='Sentuh bahagian dalam video.';return}
    const f=getFile(),start=video.currentTime,id=++request;
    const valid=()=>id===request&&active&&getFile()===f&&video.isConnected;
    cancelPick();video.pause();pick.disabled=true;
    try{
      let selected=null;
      note.textContent='Mencari bahu dan pinggul berdekatan titik pilihan…';
      for(const delta of [0,.12,-.12,.26,-.26,.4,-.4]){
        if(start+delta<0||start+delta>=video.duration&&delta)continue;
        if(delta)await seek(start+delta);
        if(!valid())return;
        if(video.seeking||video.readyState<2)continue;
        const list=candidates(engine,video);
        selected=atTap(list,x,y);if(!selected&&list.length<=1)selected=atTap(crop(engine,video,x,y),x,y);
        if(selected)break;
        if(list.length>1)break;
      }
      if(!selected){
        if(valid()&&video.currentTime!==start)await seek(start);
        if(valid())note.textContent='Tiada padanan tunggal. Jeda ketika bahu jelas atau gunakan semakan tanpa jejak.';
        return;
      }
      const t=video.currentTime;
      pending=[];prev={...selected,t};blocked=false;
      targets.set(f,[...(targets.get(f)||[]).filter(a=>!a.auto&&Math.abs(a.t-t)>.5),prev]);
      scans.delete(f);previous=-1;draw(selected);
      note.textContent='Perenang dipilih pada '+t.toFixed(2)+' s. Mainkan video untuk menyemak jejak.';
    }catch{if(valid())note.textContent='Carian terganggu. Semak video secara manual.'}
    finally{pick.disabled=false}
  };
  function draw(selected){
    if(pick.disabled&&!selected?.body||!active||video.readyState<2||!video.isConnected||video.srcObject)return;
    const t=video.currentTime;
    if(t===previous||!video.paused&&Math.abs(t-previous)<.07)return;
    previous=t;
    const data=scans.get(getFile());
    let skeleton,hint;
    if(data){
      let lo=0,hi=data.length-1;
      while(lo<hi){
        const mid=(lo+hi+1)>>1;
        if(data[mid].t<=t)lo=mid;else hi=mid-1;
      }
      const f=data[lo],fresh=Math.abs(f.t-t)<.25;
      skeleton=fresh?f.skeleton:{};
      if(fresh)hint=f.guide;
    }else{
      const list=selected?.body?[selected]:candidates(engine,video),anchors=targets.get(getFile())||[];
      const anchor=anchors.find(a=>Math.abs(t-a.t)<.09);
      if(anchor){prev=anchor;blocked=false;pending=[]}
      if(!prev&&anchors.length)prev=anchors.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b);
      if(prev&&list.filter(p=>distance(p,prev)<.05+.55*prev.size).length>1)blocked=true;
      let match=blocked||!prev?null:choose(list,prev,t);
      if(!prev&&!blocked){
        const q=swimmer(list);
        if(!q||overlap(list,q))pending=[];
        else{
          if(pending.length&&!choose(list,pending.at(-1),t))pending=[];
          pending.push({...q,t});
          if(pending.length>=3)match=pending.at(-1);
        }
      }
      if(!match&&prev&&!blocked){
        if(list.length>1)blocked=true;
        const probe=reconnect(list,prev,t);
        if(!probe)pending=[];
        else{
          const last=pending.at(-1);
          if(last&&(t<last.t||!choose(list,last,t)))pending=[];
          if(!last||Math.abs(last.t-t)>.02)pending.push(probe);
          if(pending.length>=3)match=probe;
        }
      }
      if(match){
        pending=[];prev=match;
        
      }
      skeleton=match?.body||{};
    }
    layer.width=video.videoWidth;
    layer.height=video.videoHeight;
    const w=layer.width,h=layer.height;
    values.textContent=angles(skeleton,w,h).map((v,i)=>v==null?null:labels[i]+' '+v+'°').filter(Boolean).join(' · ');
    const xy=p=>[p[0]*w,p[1]*h];
    ctx.lineWidth=Math.max(2,w/240);
    ctx.strokeStyle='#00ffdf';
    ctx.fillStyle='#ffe65b';
    ctx.shadowColor='#052e44';ctx.shadowBlur=4;
    for(const [a,b] of links){
      if(!skeleton[a]||!skeleton[b])continue;
      ctx.beginPath();ctx.moveTo(...xy(skeleton[a]));ctx.lineTo(...xy(skeleton[b]));ctx.stroke();
    }
    for(const p of Object.values(skeleton)){
      ctx.beginPath();ctx.arc(...xy(p),ctx.lineWidth*1.6,0,2*Math.PI);ctx.fill();
    }
    if(hint){
      ctx.save();ctx.strokeStyle='#ffca39';ctx.setLineDash([w/80,w/100]);ctx.beginPath();
      ctx.arc(...xy(hint),Math.min(w,h)*.08,0,2*Math.PI);ctx.stroke();ctx.restore();
      note.textContent='Bulatan putus-putus ialah anggaran posisi sahaja. Tiada ukuran sendi.';return
    }
    note.textContent=Object.keys(skeleton).length<4?(prev?'Jejak terhenti. Pilih semula perenang yang sama jika perlu.':'Mainkan video untuk mengesan perenang secara automatik. Jika perlu, jeda dan pilih perenang.'):'Titik kuning menunjukkan anggaran kedudukan sendi. Semak pada video asal.';
  }
  function tick(){
    if(!active||!video.isConnected)return;
    try{draw()}catch{off();note.textContent='Penjejakan terganggu. Cuba semula.';return}
    if(!video.paused&&!video.ended)raf=requestAnimationFrame(tick);
  }
  function off(){
    pending=[];request++;values.textContent='';cancelPick();prev=null;blocked=false;active=false;previous=-1;cancelAnimationFrame(raf);
    ctx.clearRect(0,0,layer.width,layer.height);
    toggle.textContent='Jejak badan';toggle.setAttribute('aria-pressed','false');note.textContent='';
  }
  toggle.onclick=async()=>{
    tried=true;if(active)return off();
    if(!getFile()||video.srcObject){note.textContent='Pilih video atau hentikan rakaman dahulu.';return}
    const token=request;toggle.disabled=true;note.textContent='Memuatkan penjejak…';
    try{
      [engine]=await Promise.all([model(),initCV()]);if(request!==token||!video.isConnected)return;active=true;toggle.textContent='Matikan penjejak';
      toggle.setAttribute('aria-pressed','true');tick();
    }catch{off();note.textContent='Penjejak tidak dapat dimuatkan. Semak internet dan sokongan pelayar.'}
    finally{toggle.disabled=false}
  };
  function step(delta){
    if(video.srcObject||!getFile())return;
    video.pause();video.currentTime=Math.max(0,Math.min(video.duration||Infinity,video.currentTime+delta));
  }
  back.onclick=()=>step(-.1);next.onclick=()=>step(.1);
  video.addEventListener('playing',()=>{cancelAnimationFrame(raf);if(!tried&&!toggle.disabled&&getFile()&&!video.srcObject&&!panel.hidden)toggle.click();else tick()});
  video.addEventListener('seeked',draw);
  video.addEventListener('loadeddata',()=>{if(!active&&!toggle.disabled&&getFile()&&!video.srcObject&&!panel.hidden&&video.isConnected&&video.getClientRects().length)toggle.click();else draw()});
  video.addEventListener('emptied',()=>{off();tried=false});
  video.closest('#review')?.addEventListener('close',()=>{off();video.pause()},{once:true});
  return {wrap,panel,off};
}

