const links=[[0,11],[0,12],[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[27,31],[24,26],[26,28],[28,32]];
const joints=new Set(links.flat());
let modelPromise, lastTime=0;
async function tracker(){
  const {FilesetResolver,PoseLandmarker}=await import('./pose/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks('/pose');
  return PoseLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:'/pose/model.task'},runningMode:'VIDEO',
    numPoses:1,minPoseDetectionConfidence:0.45,minPosePresenceConfidence:0.45
  });
}
async function model(){
  if(!modelPromise)modelPromise=tracker().catch(error=>{modelPromise=null;throw error});
  return modelPromise;
}
function points(engine,image){
  lastTime=Math.max(lastTime+1,performance.now());
  const pose=engine.detectForVideo(image,lastTime).landmarks[0]||[];
  const result={};
  for(const i of joints){
    const p=pose[i];
    if(p&&p.visibility>=0.55&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)result[i]=[p.x,p.y];
  }
  return result;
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
    notify('Memuatkan penjejak badan…');
    const engine=await model();
    engine.reset?.();
    const all=[], frames=[];
    const count=Math.min(240,Math.max(2,Math.ceil(duration*10)));
    const best=document.createElement('canvas');
    let current=-1,quality=-1,time=0,detected=0;
    function keep(){frames.push({time,data:jpeg(best)})}
    for await(const frame of sink.canvases()){
      const t=Math.max(0,frame.timestamp);
      const group=Math.min(count-1,Math.floor(t/duration*count));
      if(group!==current){
        if(current>=0)keep();
        current=group;
        quality=-1;
      }
      const skeleton=points(engine,frame.canvas);
      const visible=Object.keys(skeleton).length;
      all.push({t,skeleton});
      if(visible>=4)detected++;
      const rank=visible-Math.abs(t*count/duration-group-0.5);
      if(rank>quality){
        best.width=frame.canvas.width;
        best.height=frame.canvas.height;
        best.getContext('2d').drawImage(frame.canvas,0,0);
        quality=rank;
        time=Number(t.toFixed(3));
      }
      if(all.length%8===0){
        notify('Menjejak badan · '+Math.min(99,Math.floor(t/duration*100))+'% · '+all.length+' bingkai');
        await new Promise(done=>setTimeout(done,0));
      }
    }
    if(current>=0)keep();
    if(frames.length<2||all.at(-1).t<duration-1)throw Error('Video tidak lengkap.');
    scans.set(file,all);
    return {frames,decoded:all.length,detected};
  }finally{input.dispose()}
}
export function controls(video,file){
  const wrap=document.createElement('div');
  wrap.className='trackView';
  video.before(wrap);
  wrap.append(video);
  const layer=document.createElement('canvas');
  wrap.append(layer);
  const panel=document.createElement('div');
  panel.innerHTML='<div class="actions"><button type="button" class="soft" aria-pressed="false">Jejak badan</button><button type="button" class="soft">−0.1 s</button><button type="button" class="soft">+0.1 s</button></div><p class="muted" role="status"></p>';
  wrap.after(panel);
  const [toggle,back,next]=panel.querySelectorAll('button');
  const note=panel.querySelector('p');
  const ctx=layer.getContext('2d');
  let active=false,engine,raf,previous=-1;
  const getFile=()=>typeof file==='function'?file():file;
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
      skeleton=data[lo].skeleton;
    }else skeleton=points(engine,video);
    layer.width=video.videoWidth;
    layer.height=video.videoHeight;
    const w=layer.width,h=layer.height;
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
    note.textContent=Object.keys(skeleton).length<4?'Badan kurang jelas pada kedudukan ini.':'Titik kuning menunjukkan anggaran kedudukan sendi. Semak pada video asal.';
  }
  function tick(){
    if(!active||!video.isConnected)return;
    try{draw()}catch{off();note.textContent='Penjejakan terganggu. Cuba semula.';return}
    if(!video.paused&&!video.ended)raf=requestAnimationFrame(tick);
  }
  function off(){
    active=false;previous=-1;cancelAnimationFrame(raf);
    ctx.clearRect(0,0,layer.width,layer.height);
    toggle.textContent='Jejak badan';toggle.setAttribute('aria-pressed','false');note.textContent='';
  }
  toggle.onclick=async()=>{
    if(active)return off();
    if(!getFile()||video.srcObject){note.textContent='Pilih video atau hentikan rakaman dahulu.';return}
    toggle.disabled=true;note.textContent='Memuatkan penjejak…';
    try{
      engine=await model();active=true;toggle.textContent='Matikan penjejak';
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

