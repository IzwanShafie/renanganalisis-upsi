import {initCV,colour,angles,labels,measure} from './ukuran.js?v=91';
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
function candidates(engine,image){
  const direct=detect(engine,image,0,image);
  if(direct.length)return direct;
  const w=image.videoWidth||image.width,h=image.videoHeight||image.height;
  const canvas=rotated??=document.createElement('canvas'),scale=Math.min(1,640/Math.max(w,h));
  canvas.width=Math.round(h*scale);canvas.height=Math.round(w*scale);
  const ctx=canvas.getContext('2d');
  for(const sign of [1,-1]){
    ctx.setTransform(1,0,0,1,canvas.width/2,canvas.height/2);
    ctx.rotate(sign*Math.PI/2);
    ctx.drawImage(image,-canvas.height/2,-canvas.width/2,canvas.height,canvas.width);
    const list=detect(engine,canvas,sign,image);
    if(list.length)return list;
  }
  return [];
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
    list.push({x,y,size,body,tone:colour(original,x,y,size)});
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
export function hasTarget(file){return targets.has(file)}
export async function scan(file,notify){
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
    return await scanSource(file,notify,sink,width,height,duration);
  }finally{input.dispose()}
}
export async function scanSource(file,notify,sink,width,height,duration,sampled=false){
    notify('Memuatkan penjejak badan…');
    const [engine,opencv]=await Promise.all([model(),initCV()]);
    engine.reset?.();
    const all=[], frames=[];
    const count=Math.min(240,Math.max(2,Math.ceil(duration*10)));
    const best=document.createElement('canvas');
    let current=-1,quality=-1,time=0,detected=0;
    let deg;function keep(){frames.push({time,data:jpeg(best),deg})}
    const anchors=targets.get(file)||[];
    for await(const frame of sink.canvases()){
      const t=Math.max(0,frame.timestamp);
      all.push({t,list:candidates(engine,frame.canvas),skeleton:{}});
      if(all.length%8===0){
        notify('Menjejak badan · '+Math.min(95,Math.floor(t/duration*95))+'% · '+all.length+' bingkai');
        await new Promise(done=>setTimeout(done,0));
      }
    }
    if(!all.length||all.at(-1).t<duration-1)throw Error('Video tidak lengkap.');
    const seeds=anchors.map(a=>{
      const i=all.reduce((best,f,j)=>Math.abs(f.t-a.t)<Math.abs(all[best].t-a.t)?j:best,0);
      const p=choose(all[i].list,a,all[i].t);
      if(!p)throw lockError('Sasaran kurang jelas. Tekan Pilih perenang pada bingkai yang lebih jelas.');
      return {i,p};
    }).sort((a,b)=>a.i-b.i);
    if(!seeds.length){
      const i=all.findIndex(f=>f.list.length);
      if(i<0||all[i].list.length!==1)throw lockError('Jeda pada bingkai yang jelas dan tekan Pilih perenang. Jika badan masih terlindung, gunakan semakan manual.');
      seeds.push({i,p:choose(all[i].list,null,all[i].t)});
    }
    for(const {i,p} of seeds){
      all[i].skeleton=p.body;
      for(const direction of [-1,1]){
        let prev=p;
        for(let j=i+direction;all[j]&&!Object.keys(all[j].skeleton).length;j+=direction){
          const f=all[j];
          if(Math.abs(f.t-prev.t)>.55)break;
          if(f.list.filter(p=>distance(p,prev)<.05+.55*prev.size).length>1)break;
          const match=choose(f.list,prev,f.t);
          if(match){prev=match;f.skeleton=match.body}
        }
      }
    }
    for(const frame of all)delete frame.list;
    const motion=measure(all,width,height,opencv);
    scans.set(file,all);
    let index=0;
    for await(const frame of sink.canvases()){
      const f=all[index++];
      if(!f||Math.abs(Math.max(0,frame.timestamp)-f.t)>.002)throw lockError('Bingkai tidak sepadan. Cuba video lain.');
      const {t,skeleton}=f;
      const visible=Object.keys(skeleton).length;
      if(!visible)continue;
      detected++;
      const group=Math.min(count-1,Math.floor(t/duration*count));
      if(group!==current){if(current>=0)keep();current=group;quality=-1}
      const rank=visible-Math.abs(t*count/duration-group-.5);
      if(rank>quality){
        best.width=frame.canvas.width;best.height=frame.canvas.height;
        best.getContext('2d').drawImage(frame.canvas,0,0);
        mark(best,skeleton);deg=f.deg;
        quality=rank;time=Number(t.toFixed(3));
      }
    }
    if(current>=0)keep();
    if(frames.length<2)throw lockError('Jejak terlalu singkat. Pilih semula perenang yang sama pada bahagian lain video.');
    return {frames,decoded:all.length,detected,motion,sampled};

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
  let active=false,engine,raf,previous=-1;
  const getFile=()=>typeof file==='function'?file():file;

  let prev=null,blocked=false;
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
  layer.onclick=e=>{
    const box=layer.getBoundingClientRect(),scale=Math.min(box.width/video.videoWidth,box.height/video.videoHeight);
    const x=.5+(e.clientX-box.left-box.width/2)/(scale*video.videoWidth);
    const y=.5+(e.clientY-box.top-box.height/2)/(scale*video.videoHeight);
    const list=candidates(engine,video).filter(p=>distance(p,{x,y})<Math.max(.055,p.size*.75));
    if(list.length!==1){note.textContent='Sasaran kurang jelas. Sentuh lebih dekat pada dada atau pilih bingkai lain.';return}
    const f=getFile(),t=video.currentTime;
    prev={...list[0],t};blocked=false;
    targets.set(f,[...(targets.get(f)||[]).filter(a=>!a.auto).filter(a=>Math.abs(a.t-t)>.05),prev]);
    scans.delete(f);cancelPick();previous=-1;draw();
  };
  function draw(){
    if(!active||video.readyState<2||!video.isConnected||video.srcObject)return;
    const t=video.currentTime;
    if(t===previous)return;
    previous=t;
    const data=scans.get(getFile());
    let skeleton;
    if(data){
      let lo=0,hi=data.length-1;
      while(lo<hi){
        const mid=(lo+hi+1)>>1;
        if(data[mid].t<=t)lo=mid;else hi=mid-1;
      }
      skeleton=Math.abs(data[lo].t-t)<.25?data[lo].skeleton:{};
    }else{
      const list=candidates(engine,video),anchors=targets.get(getFile())||[];
      const anchor=anchors.find(a=>Math.abs(t-a.t)<.09);
      if(anchor){prev=anchor;blocked=false}
      if(!prev&&anchors.length)prev=anchors.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b);
      if(!prev&&list.length>1||prev&&list.filter(p=>distance(p,prev)<.05+.55*prev.size).length>1)blocked=true;
      const match=blocked?null:choose(list,prev,t);
      if(match){
        prev=match;
        if(!anchors.length)targets.set(getFile(),[{...match,auto:true}]);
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
    note.textContent=Object.keys(skeleton).length<4?'Jejak terhenti. Jeda dan pilih semula perenang yang sama.':'Titik kuning menunjukkan anggaran kedudukan sendi. Semak pada video asal.';
  }
  function tick(){
    if(!active||!video.isConnected)return;
    try{draw()}catch{off();note.textContent='Penjejakan terganggu. Cuba semula.';return}
    if(!video.paused&&!video.ended)raf=requestAnimationFrame(tick);
  }
  function off(){
    values.textContent='';cancelPick();prev=null;blocked=false;active=false;previous=-1;cancelAnimationFrame(raf);
    ctx.clearRect(0,0,layer.width,layer.height);
    toggle.textContent='Jejak badan';toggle.setAttribute('aria-pressed','false');note.textContent='';
  }
  toggle.onclick=async()=>{
    if(active)return off();
    if(!getFile()||video.srcObject){note.textContent='Pilih video atau hentikan rakaman dahulu.';return}
    toggle.disabled=true;note.textContent='Memuatkan penjejak…';
    try{
      [engine]=await Promise.all([model(),initCV()]);active=true;toggle.textContent='Matikan penjejak';
      toggle.setAttribute('aria-pressed','true');tick();
    }catch{off();note.textContent='Penjejak tidak dapat dimuatkan. Semak internet dan sokongan pelayar.'}
    finally{toggle.disabled=false}
  };
  function step(delta){
    if(video.srcObject||!getFile())return;
    video.pause();video.currentTime=Math.max(0,Math.min(video.duration||Infinity,video.currentTime+delta));
  }
  back.onclick=()=>step(-.1);next.onclick=()=>step(.1);
  video.addEventListener('playing',()=>{cancelAnimationFrame(raf);tick()});
  video.addEventListener('seeked',draw);
  video.addEventListener('loadeddata',draw);
  video.addEventListener('emptied',off);
  video.closest('dialog')?.addEventListener('close',()=>{off();video.pause()},{once:true});
  return {wrap,panel,off};
}

