let loading;
export async function initCV(){
  if(!loading)loading=new Promise((resolve,reject)=>{
    const el=document.createElement('script');
    el.src='/pose/opencv.js';
    el.onerror=()=>reject(Error('OpenCV'));
    el.onload=()=>{
      const ready=cv=>{if(cv?.Mat)resolve(true);else if(cv)cv.onRuntimeInitialized=()=>resolve(true);else reject(Error('OpenCV'))};
      if(window.cv?.then)window.cv.then(ready);else ready(window.cv);
    };
    document.head.append(el);
  });
  return Promise.race([loading,new Promise(done=>setTimeout(()=>done(false),18000))]).catch(()=>false);
}
let tile;
// Small colour signature around the selected torso, not a face identifier.
export function colour(image,x,y,size){
  if(!globalThis.cv?.Mat)return null;
  if(!tile){tile=document.createElement('canvas');tile.width=tile.height=16}
  const ctx=tile.getContext('2d',{willReadFrequently:true});
  const w=image.videoWidth||image.width,h=image.videoHeight||image.height;
  const d=Math.max(5,size*.45*Math.min(w,h));
  ctx.drawImage(image,x*w-d/2,y*h-d/2,d,d,0,0,16,16);
  const src=cv.matFromImageData(ctx.getImageData(0,0,16,16)),dst=new cv.Mat();
  try{
    cv.cvtColor(src,dst,cv.COLOR_RGBA2RGB);
    cv.cvtColor(dst,dst,cv.COLOR_RGB2Lab);
    return cv.mean(dst).slice(0,3)
  }finally{src.delete();dst.delete()}
}
export function angles(body,w,h){
  const point=i=>body[i]&&[body[i][0]*w,body[i][1]*h];
  return [[11,13,15],[12,14,16],[23,25,27],[24,26,28]].map(ids=>{
    const [a,b,c]=ids.map(point);
    if(!a||!b||!c)return null;
    const x=a[0]-b[0],y=a[1]-b[1],u=c[0]-b[0],v=c[1]-b[1];
    if(Math.min(Math.hypot(x,y),Math.hypot(u,v))<.012*Math.max(w,h))return null;
    return Math.round(Math.atan2(Math.abs(x*v-y*u),x*u+y*v)*180/Math.PI)
  })
}
export function measure(all,w,h,opencv){
  const rows=[], strokes=[], rests=[],arms=[{},{}],legs=[{},{}],kicks=[];let legSeen=0;
  let prev,still,active,moving,seen=0,armSeen=0;
  for(const f of all){
    const t=+f.t.toFixed(3),b=f.skeleton,deg=angles(b,w,h);
    f.deg=deg;
    const hips=[b[23],b[24]].filter(Boolean);
    const depth=hips.length?Math.round(100*hips.reduce((v,p)=>v+p[1],0)/hips.length):null;
    let leg=false;
    for(let i=0;i<2;i++){
      const hip=b[23+i],foot=b[27+i],shoulder=b[11+i],state=legs[i];
      if(!hip||!foot||!shoulder)continue;
      const length=Math.hypot((hip[0]-shoulder[0])*w,(hip[1]-shoulder[1])*h);
      if(length<.055*Math.max(w,h))continue;
      leg=true;
      const y=(foot[1]-hip[1])*h/length;
      if(state.last==null||t-state.last>.22){state.top=y;state.bottom=y;state.down=false}
      state.last=t;
      if(!state.down){
        state.top=Math.min(state.top,y);
        if(y-state.top>.18){state.down=true;state.bottom=y;state.peak=t}
      }else{
        if(y>state.bottom){state.bottom=y;state.peak=t}
        if(state.bottom-y>.13){
          if(state.peak-(state.hit??-10)>.22){kicks.push([state.peak,i]);state.hit=state.peak}
          state.down=false;state.top=y
        }
      }
    }
    if(leg)legSeen++;
    if(!rows.length||t-rows.at(-1)[0]>=.095)rows.push([t,...deg,depth]);
    let any=false;
    for(let i=0;i<2;i++){
      const a=b[11+i],hip=b[23+i],p=b[15+i],state=arms[i];
      if(!a||!hip||!p)continue;
      const x=(a[0]-hip[0])*w,y=(a[1]-hip[1])*h,L=x*x+y*y;
      if(L<(.055*Math.max(w,h))**2)continue;
      any=true;
      const reach=((p[0]-a[0])*w*x+(p[1]-a[1])*h*y)/L;
      if(t-state.last>.35)state.start=null;
      state.last=t;
      if(reach>.34){if(state.start==null||t-state.start>2.8)state.start=t}
      if(reach<-.38&&state.start!=null&&t-state.start>=.16){
        if(t-state.start<=2.8&&t-(state.hit??-10)>.58&&t-(strokes.at(-1)?.[0]??-10)>.2){
          strokes.push([t,i]);state.hit=t
        }
        state.start=null
      }
    }
    if(any)armSeen++;
    const ids=[11,12,23,24].filter(k=>b[k]);
    if(ids.length<2)continue;
    seen++;
    const pos=[0,1].map(j=>ids.reduce((s,k)=>s+b[k][j],0)/ids.length);
    if(!prev||t-prev.t>.35){
      still=active=moving=null;prev={t,pos,deg};continue
    }
    const gap=Math.hypot(pos[0]-prev.pos[0],pos[1]-prev.pos[1]);
    const diffs=deg.flatMap((d,i)=>d!=null&&prev.deg[i]!=null?[Math.abs(d-prev.deg[i])]:[]);
    if(!diffs.length){still=active=moving=null;prev={t,pos,deg};continue}
    if(gap<.025&&Math.max(...diffs)<=16){
      moving=null;
      if(still==null)still=prev.t;
      if(t-still>=2.2&&still>1&&still>(strokes.at(-1)?.[0]??-1))active=still;
      prev={...prev,t};
    }else{
      if(active!=null){
        moving??=t;
        if(t-moving<.35){prev={...prev,t};continue}
        rests.push([active,moving]);active=null
      }
      still=moving=null;prev={t,pos,deg}
    }
  }
  return {rows,strokes,kicks,legSeen,rests,seen,armSeen,frames:all.length,opencv}
}
export const labels=['Siku kiri','Siku kanan','Lutut kiri','Lutut kanan'];
const options=[...labels,'Kedudukan menegak pinggul'];
export function chart(host,m,video){
  if(!m?.rows?.length)return;
  host.className='motion';
  host.innerHTML='<small>UKURAN GERAKAN · 2D</small><h3>Analisis perenang</h3><div class="numbers"></div><label>Sudut sendi<select>'+options.map((n,i)=>'<option value="'+i+'">'+n+'</option>').join('')+'</select></label><canvas width="840" height="290"></canvas><output></output><p class="muted">Sentuh graf untuk menyemak video. Ruang kosong menunjukkan sendi terlindung atau jejak terputus.</p><details><summary>Cap masa kayuhan</summary></details><h4>Kemungkinan berhenti</h4><div class="events"></div><p class="muted">Semak setiap jeda dalam video penuh. Abaikan pusingan dan penamat. Masukkan bilangan yang disahkan di Endurance.</p>';
  const $=q=>host.querySelector(q);
  $('.numbers').textContent=(m.armSeen?m.strokes.length:'—')+' kayuhan · '+(m.legSeen?m.kicks.length:'—')+' tendangan dikesan · '+m.seen+'/'+m.frames+' bingkai dijejak · '+(m.opencv?'OpenCV + MediaPipe':'MediaPipe sahaja');
  function event(parent,t,text){
    const btn=document.createElement('button');btn.type='button';btn.className='soft';btn.textContent=text;
    btn.onclick=()=>{video.pause();video.currentTime=+t;video.scrollIntoView({block:'center'})};parent.append(btn)
  }
  for(const [t,i] of m.strokes)event($('details'),t,(i?'Kanan ':'Kiri ')+t+' s');
  for(const [t,end] of m.rests)event($('.events'),t,t+' – '+end+' s');
  if(!m.rests.length)$('.events').textContent='Tiada jeda yang dapat disahkan secara automatik.';
  const canvas=$('canvas'),c=canvas.getContext('2d'),last=m.rows.at(-1)[0]||1;
  function paint(){
    const k=1+Number($('select').value),hip=k===5,unit=hip?'%':'°';
    c.clearRect(0,0,840,290);c.font='26px sans-serif';c.fillStyle='#28566b';
    for(const v of [0,90,180]){
      c.fillText((hip?Math.round(100-v/1.8):v)+unit,2,215-v);c.fillStyle='#cadfe5';c.fillRect(75,207-v,740,2);c.fillStyle='#28566b'
    }
    c.fillText('0 s',75,266);c.fillText(last.toFixed(1)+' s',680,266);
    c.beginPath();let pen=false,near=null;
    for(const row of m.rows){
      if(Math.abs(row[0]-video.currentTime)<.12)near=row[k];
      if(row[k]==null){pen=false;continue}
      const x=75+740*row[0]/last,y=hip?27+1.8*row[k]:207-row[k];
      if(pen)c.lineTo(x,y);else c.moveTo(x,y);pen=true;
    }
    c.lineWidth=5;c.strokeStyle='#047872';c.stroke();c.fillStyle='#cc5600';c.fillRect(75+740*Math.min(1,video.currentTime/last),18,4,202);
    $('output').textContent=video.currentTime.toFixed(2)+' s · '+options[k-1]+' '+(near==null?'—':near+unit)+(hip?' dari atas bingkai':'')
  }
  canvas.onclick=e=>{video.pause();video.currentTime=last*Math.max(0,Math.min(1,(e.offsetX/canvas.clientWidth*840-75)/740))};
  $('select').onchange=paint;video.addEventListener('timeupdate',paint);paint();
}