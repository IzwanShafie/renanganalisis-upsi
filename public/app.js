import {checkSeries,applyReview,activeRows,validSeries} from './konsistensi.js?v=114';
import {ledger,mount,auditReport,csvAudit,quickMark} from './semak.js?v=114';
import {plan,combine} from './bukti.js?v=114';
import {analisisLatar} from './analisis-latar.js';
import {rubric,names,scores,empty} from './rubric.js';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),time=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const tell=s=>{if(!$('review').hidden&&$('reviewMsg'))$('reviewMsg').textContent=s;$('notice').textContent=s;if(!$('review').hidden&&$('feedback'))$('feedback').textContent=s};
function newSession(){return {...empty(),duration:0,method:10,series:[[],[],[],[]]}}
let r=newSession(),blob=null,url='',stream,rec,began,resting=false,configured=false,busy=false,entries=[];
const fields=[['name','Nama pelajar','Nama penuh pelajar'],['matric','Nombor matrik','Contoh: D202310001'],['group','Kumpulan','Contoh: Kumpulan A'],['assessor','Nama pensyarah atau penilai','Nama penuh penilai'],['date','Tarikh penilaian',''],['pool','Panjang kolam','']];
$('fields').innerHTML=fields.map(([id,label,ph])=>'<label>'+label+(id==='pool'?'<select id="pool"><option value="25">25 meter</option><option value="50">50 meter</option></select>':'<input required maxlength="160" id="'+id+'" type="'+(id==='date'?'date':'text')+'" placeholder="'+ph+'">')+'</label>').join('');
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
$('date').value=today();const hint=()=>$('lengthHint').textContent=$('pool').value==='25'?'25 meter × 2 panjang kolam = 50 meter.':'50 meter × 1 panjang kolam = 50 meter.';hint();$('pool').onchange=hint;
$('componentList').innerHTML=names.map(n=>'<div class="row">'+n+'<em>5 markah</em></div>').join('');
const db=new Promise((resolve,reject)=>{const q=indexedDB.open('trackswim-v1',1);q.onupgradeneeded=()=>{q.result.createObjectStore('records',{keyPath:'id'});q.result.createObjectStore('videos')};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
async function transaction(stores,mode,fn){const d=await db;return new Promise((resolve,reject)=>{const t=d.transaction(stores,mode),req=fn(t);t.oncomplete=()=>resolve(req?.result);t.onerror=t.onabort=()=>reject(t.error||Error('Storan gagal'))})}
async function list(){entries=await transaction(['records'],'readonly',t=>t.objectStore('records').getAll());entries.filter(x=>x.status==="Draf"&&x.fromAI&&x.method===10).forEach(applyReview);entries.sort((a,b)=>b.date.localeCompare(a.date)||b.updated-a.updated);renderList()}
let originTab='penilaian';
function closeReview(){
 if($('review').hidden)return;
 $('review').dispatchEvent(new Event('close'));
 $('review').hidden=true;document.querySelector('main').hidden=false;$('notice').textContent='';
 if(location.hash==='#semakan'||location.hash==='#laporan')history.replaceState(null,'','#'+originTab);
 document.title='RenangAnalisis · Penilaian renang';
 window.scrollTo(0,0);
}
function openReview(report=false){
 originTab=location.hash==='#rekod'?'rekod':'penilaian';
 const shell=$('review'),body=$('reviewBody');
 document.querySelector('main').hidden=true;shell.hidden=false;
 document.title='RenangAnalisis · '+(report?'Laporan individu':'Semakan prestasi');
 history.pushState(null,'',report?'#laporan':'#semakan');
 shell.querySelector('button').onclick=()=>history.back();
 shell.querySelector('button').textContent='← Kembali ke '+originTab;
 shell.querySelector('strong').textContent=report?'Laporan individu':'Semakan prestasi';
 const resize=t=>{if(t.matches('textarea')&&t.offsetWidth){t.style.height='auto';t.style.height=(t.scrollHeight+6)+'px'}};
 body.querySelectorAll('textarea').forEach(resize);
 body.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)d.querySelectorAll('textarea').forEach(resize)}));
 body.addEventListener('input',grow);
 function focusTop(){shell.focus({preventScroll:true});window.scrollTo(0,0)}
 focusTop();
}
function grow(e){const t=e.target;if(t.matches('textarea')){t.style.height='auto';t.style.height=(t.scrollHeight+6)+'px'}}
function coaching(x){
 if(x.method!==10)return '';
 const blocks=[];
 for(let i=0;i<4;i++){
  const criteria=rubric[names[i]].map((label,k)=>({label,...checkSeries(activeRows(x,i),k,x.duration,false,!!x.fromAI)}));
  const focus=criteria.filter(c=>c.score===0).sort((a,b)=>a.good/a.n-b.good/b.n)[0];
  const strength=criteria.find(c=>c.score===1);
  const line=(c,title)=>c?'<p><b>'+title+'</b> '+esc(c.label)+' Kriteria ini dipenuhi dalam '+c.good+' daripada '+c.n+' gerakan jelas yang disemak.</p>':'';
  if(focus||strength)blocks.push('<h4>'+names[i]+'</h4>'+line(strength,'Kekalkan')+line(focus,'Beri perhatian'));
 }
 return blocks.length?'<section class="coach"><small>MAKLUM BALAS PELAJAR</small><h3>Fokus sesi seterusnya</h3><p>Berdasarkan gerakan yang dinilai setakat ini. Gerakan yang terlindung tidak termasuk dalam kiraan ini.</p>'+blocks.join('')+'</section>':'';
}
function overview(){
 if($('coach'))$('coach').innerHTML=coaching(r);
 const card=$('overview');if(!card)return;
 const count=r.criteria.filter(c=>c.score===0||c.score===1).length;
 const parts=scores(r).parts;
 const heading=r.finished==='no'?'Tidak tamat · Tiada jumlah akhir':totalLabel(r,true).split(' · ')[0];
 card.innerHTML='<small>'+(r.fromAI?(r.updated?'PENILAIAN TERSIMPAN':'CADANGAN MARKAH AI'):'PENILAIAN MANUAL')+'</small><h3>'+esc(heading)+'</h3>'+
 '<p>'+count+' daripada 20 kriteria teknik mempunyai markah.'+(parts[4]===null?' Bilangan berhenti belum pasti.':r.autoStops?' AI mengesan '+r.stops+' kejadian berhenti dalam sampel.':'')+'</p>'+(r.fromAI?'<p>Markah berdasarkan gerakan yang jelas dalam sampel video sahaja.</p><button type="button" data-save-ai>'+ (r.updated?'Simpan perubahan':'Simpan cadangan AI')+'</button>':'')+'<div>'+names.map((n,i)=>{
 const group=r.criteria.slice(i*5,i*5+5).filter(c=>c.score===0||c.score===1);
 const label=parts[i]!==null?parts[i]+' / 5':i===4?'Semak berhenti':group.length?group.filter(c=>c.score===1).length+' / 5 · '+group.length+' dinilai':'Bukti terhad';
 return '<button type="button" data-go="'+i+'">'+n+'<b>'+esc(label)+'</b></button>'
 }).join('')+'</div><button type="button" data-go="5">Ulasan dan simpan ↓</button>';
 card.onclick=e=>{if(e.target.closest('[data-save-ai]')){if(!$('draft').disabled){$('draft').disabled=true;save(false).finally(()=>{$('draft').disabled=false})}return}const id=e.target.closest('button')?.dataset.go;if(!id)return;const dest=id==='5'?$('summary').parentElement:$('score'+id).closest('details');if(id!=='5')dest.open=true;dest.scrollIntoView({block:'start'})};
}
function route(){if(['#semakan','#laporan'].includes(location.hash)){if(!$('review').hidden)return;history.replaceState(null,'','#penilaian')}closeReview();let tab=location.hash.slice(1);if(!['rekod','panduan'].includes(tab))tab='penilaian';for(const n of ['rekod','panduan','penilaian'])$(n).hidden=n!==tab;document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+tab));if(tab==='rekod')list().catch(()=>tell('Rekod tidak boleh dibuka. Semak storan pelayar.'))}onhashchange=route;route();
function metadata(){if(!$('details').reportValidity())return false;for(const [id] of fields){r[id]=$(id).value.trim();if(!r[id]){tell('Lengkapkan semua medan.');return false}}return true}
$('details').onsubmit=e=>{e.preventDefault();if(metadata()){$('capture').hidden=false;$('capture').scrollIntoView({behavior:'smooth'});}};
const v=$('preview');
function playback(video){
 const wrap=document.createElement('div');wrap.className='trackView';video.before(wrap);wrap.append(video);
 const panel=document.createElement('div');wrap.after(panel);
 const actions=document.createElement('div');actions.className='actions';panel.append(actions);
 for(const delta of [-.1,.1]){
 const b=document.createElement('button');b.type='button';b.className='soft';b.textContent=(delta>0?'+':'−')+'0.1 s';
 b.onclick=()=>{video.pause();video.currentTime=Math.max(0,Math.min(video.duration||Infinity,video.currentTime+delta))};actions.append(b)
 }
 video.closest('#review')?.addEventListener('close',()=>video.pause(),{once:true});
 return panel
}
const playbackPanel=playback(v);

const rates=document.createElement('label');
rates.innerHTML='Kelajuan main semula<select><option value="1">1×</option><option value=".75">0.75×</option><option value=".5">0.5×</option><option value=".25">0.25×</option></select>';
rates.querySelector('select').onchange=e=>v.playbackRate=Number(e.target.value);
playbackPanel.prepend(rates);
const cues=[];
const cuePanel=document.createElement('div');
cuePanel.innerHTML='<p><strong>Breathing technique</strong> · Pilihan</p><p>Jeda apabila kepala mula berpusing. Tandakan sehingga enam kitaran berbeza. AI akan meneliti bingkai di sekitar masa ini jika tersedia. Tanda ini tidak memberikan markah.</p><button type="button" class="soft">Tanda pernafasan</button><div class="actions"></div>';
playbackPanel.append(cuePanel);
function cuesView(){
 const list=cuePanel.querySelector('div');list.replaceChildren();
 cuePanel.querySelector('button').disabled=cues.length>=6;
 for(const t of cues){
   const del=document.createElement('button');del.type='button';del.className='soft';
   del.textContent=t.toFixed(2)+' s ×';del.setAttribute('aria-label','Buang tanda '+t+' saat');
   del.onclick=()=>{cues.splice(cues.indexOf(t),1);cuesView()};list.append(del)
 }
}
cuePanel.querySelector('button').onclick=()=>{
 if(!blob||busy||v.readyState<2)return;
 v.pause();const t=+v.currentTime.toFixed(3);
 if(!cues.some(x=>Math.abs(t-x)<.5)&&cues.length<6)cues.push(t);
 cuesView()
};

playbackPanel.hidden=true;function shut(){stream?.getTracks().forEach(t=>t.stop());stream=null;v.srcObject=null}
function showClip(b){cues.length=0;cuesView();$('consent').checked=false;rates.querySelector("select").value="1";playbackPanel.hidden=!b;shut();if(url)URL.revokeObjectURL(url);blob=b;url=b?URL.createObjectURL(b):'';v.removeAttribute('src');if(url)v.src=url;v.muted=false;v.load();$('clipInfo').textContent=b?'Video sedia untuk semakan.':'';}
function buttons(mode){playbackPanel.hidden=mode!=='idle'||!blob||busy;for(const id of ['camera','start','stop','mark','resume'])$(id).hidden=!({idle:['camera'],ready:['camera','start'],record:['stop',resting?'resume':'mark']}[mode].includes(id));$('upload').disabled=mode==='record';$('analyse').disabled=mode==='record'||busy}
$('camera').onclick=async()=>{try{shut();if(!window.MediaRecorder||!navigator.mediaDevices)throw Error();stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});v.srcObject=stream;v.muted=true;await v.play();buttons('ready');tell('Kamera sedia. Tekan Mula rakaman.')}catch{shut();buttons('idle');tell('Kamera tidak tersedia. Semak kebenaran kamera dan gunakan HTTPS, atau pilih video dari galeri.')}};
$('start').onclick=()=>{try{const chunks=[],marks=[];resting=false;const mime=['video/webm;codecs=vp8','video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));rec=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=()=>{const b=new Blob(chunks,{type:rec.mimeType});if(b.size){r=newSession();r.marks=marks;showClip(b)}else{shut();tell('Rakaman kosong. Sila cuba semula.')}buttons('idle')};rec.onerror=()=>tell('Rakaman terganggu. Semak video sebelum meneruskan.');rec.start(1000);began=performance.now();buttons('record');$('clipInfo').textContent='Rakaman sedang berjalan.';$('mark').onclick=()=>{if(resting)return;resting=true;marks.push((performance.now()-began)/1000);buttons('record');$('clipInfo').textContent='Berhenti pada '+time(marks.at(-1))+'. Tekan Sambung renangan apabila pelajar bergerak semula.'};$('resume').onclick=()=>{resting=false;buttons('record');$('clipInfo').textContent='Rakaman sedang berjalan.'}}catch{shut();buttons('idle');tell('Rakaman tidak dapat dimulakan. Pilih dari galeri.')}};
$('stop').onclick=()=>{if(rec?.state==='recording')rec.stop()};
$('upload').onchange=e=>{const f=e.target.files[0];if(f){r=newSession();showClip(f);buttons('idle');r.marks=[]}e.target.value=''};
v.onerror=()=>{if(blob)tell('Video tidak dapat dimainkan. Pilih video MP4/H.264 atau format yang disokong pelayar ini.')};
async function status(){try{configured=(await (await fetch('/api/status',{cache:'no-store'})).json()).configured===true}catch{configured=false}}status();
function ready(){if(!metadata())return false;r.finished=$('finished').value;if(!r.finished){tell('Pilih status ujian.');return false}if(!blob||v.error){tell('Rakam atau pilih video yang boleh dimainkan dahulu.');return false}shut();if(!v.src&&url)v.src=url;buttons('idle');return true}

function frameFailure(message){return Object.assign(Error(message),{videoMessage:message})}
async function waitVideo(el,test,ms){
 const end=performance.now()+ms;
 while(!test()){
   if(el.error)throw frameFailure('Pelayar gagal menyahkod video (kod '+el.error.code+'). Cuba salinan MP4/H.264.');
   if(performance.now()>=end)throw frameFailure('Masa menunggu pemain video tamat. Kekalkan halaman ini di hadapan dan cuba semula.');
   await new Promise(done=>setTimeout(done,20))
 }
}
async function sample(){
 // Reuse the working decoder. Some phones suspend detached video elements.
 const el=v,original=el.currentTime,controls=el.controls,muted=el.muted;
 const c=document.createElement('canvas'),ctx=c.getContext('2d',{alpha:false});
 const skipped=new Set();
 el.pause();el.controls=false;el.muted=true;
 try{
   el.preload='auto';
   await waitVideo(el,()=>el.readyState>=1&&el.videoWidth>0,18000);
   if(!Number.isFinite(el.duration)){
     el.currentTime=1e8;
     await waitVideo(el,()=>Number.isFinite(el.duration)&&!el.seeking,14000)
   }
   const duration=el.duration;
   if(!(duration>0))throw frameFailure('Tempoh video tidak tersedia. Buka semula video asal.');
   const n=Math.max(2,Math.min(12000,Math.ceil(duration*16)));
   const rows=Array.from({length:n},(_,i)=>({t:(i+.5)*duration/n}));
   const {main,extra}=plan(rows,duration,cues);
   const sequence=rows.filter(row=>main.has(row)||extra.has(row));
   const count=sequence.length,frames=[],extraFrames=[];
   const scale=Math.min(1,720/Math.max(el.videoWidth,el.videoHeight));
   const w=Math.max(1,Math.round(el.videoWidth*scale)),h=Math.max(1,Math.round(el.videoHeight*scale));
   let misses=0;
   async function capture(t,i){
     const msg='Bingkai '+(i+1)+'/'+count+' · '+t.toFixed(1)+' s';
     for(let attempt=0;attempt<2;attempt++){
       try{
         tell((attempt?'Cuba semula · ':'')+msg);
         if(el.seeking||Math.abs(el.currentTime-t)>.001||el.readyState<2)el.currentTime=t;
         await waitVideo(el,()=>!el.seeking&&el.readyState>=2&&Math.abs(el.currentTime-t)<.035,attempt?6500:4500);
         if(attempt)await new Promise(done=>setTimeout(done,100));
         for(let k=0;k<9;k++){
           const factor=(attempt?.75:1)*.8**k;
           const width=Math.max(1,Math.round(w*factor)),height=Math.max(1,Math.round(h*factor));
           if(c.width!==width)c.width=width;
           if(c.height!==height)c.height=height;
           ctx.drawImage(el,0,0,width,height);
           const data=c.toDataURL('image/jpeg',attempt?.7:.8).split(',')[1];
           if(data?.startsWith('/9j/')&&data.length<=60000){misses=0;return data}
         }
       }catch(e){if(el.error)throw e}
     }
     skipped.add(i);
     if(++misses>=4)throw frameFailure('Bacaan tersekat sekitar '+t.toFixed(1)+' s selepas beberapa percubaan. Mainkan bahagian ini dan cuba semula dengan halaman aktif.');
     return null
   }
   for(let i=0;i<count;i++){
     const t=sequence[i].t,data=await capture(t,i);
     if(data)(main.has(sequence[i])?frames:extraFrames).push({time:+t.toFixed(3),data})
   }
   if(frames.length<2)throw frameFailure('Bingkai utama terlalu sedikit. Cuba salinan MP4/H.264 atau semak secara manual.');
   return {frames,extraFrames,duration,skipped:skipped.size}
 }finally{
   c.width=c.height=1;el.controls=controls;el.muted=muted;
   if(Number.isFinite(original)&&!el.error)try{el.currentTime=original}catch{}
 }
}
$('analyse').onclick=()=>analyse();
function lightBatch(rows,focus){
 if(rows.length<=72)return rows;
 const selected=new Set();
 for(const t of focus.slice(0,6)){
   const i=rows.reduce((best,row,j)=>Math.abs(row.time-t)<Math.abs(rows[best].time-t)?j:best,0);
   const start=Math.max(0,Math.min(i-4,rows.length-8));
   for(const item of rows.slice(start,start+8))selected.add(item)
 }
 const n=Math.floor((72-selected.size)/6);
 for(let i=0;i<n;i++){
   const start=Math.round(i*(rows.length-6)/(n-1));
   for(const item of rows.slice(start,start+6))selected.add(item)
 }
 const rest=rows.filter(f=>!selected.has(f)),left=72-selected.size;
 for(let i=0;i<left;i++)selected.add(rest[Math.floor((i+.5)*rest.length/left)]);
 return rows.filter(f=>selected.has(f))
}
async function analyse(){
 if(r.series?.some(rows=>rows.length)&&!confirm('Analisis semula menggantikan semakan pergerakan sesi ini jika berjaya. Teruskan?'))return;const light=$('light').checked;if(busy||!ready())return;if(!$('consent').checked){tell('Pengesahan kebenaran rakaman diperlukan.');return}busy=true;buttons('idle');$('camera').disabled=$('upload').disabled=true;tell('Analisis sedang berjalan…');let stage='video';try{await status();if(!configured){review();tell('AI belum tersedia. Semak rubrik secara manual.');return}v.pause();
const result=await sample();
const frames=light?lightBatch(result.frames,[]):result.frames;
if(!$('consent').checked){review();tell('Kebenaran ditarik balik. Tiada sampel dihantar.');return}
stage='request';
const extraFrames=light?lightBatch(result.extraFrames||[],cues):result.extraFrames||[];
let a=await analisisLatar(frames,msg=>tell('Semakan utama · '+msg));
if(!Array.isArray(a.series))throw Error('Pelayan belum menggunakan V11. Kekalkan draf dan semak penerbitan.');
let secondCount=0,secondMessage='';
if(extraFrames.length>=2&&$('consent').checked){
 try{
   const second=await analisisLatar(extraFrames,msg=>tell('Semakan tambahan · '+msg));
   a=combine(a,second);
   secondCount=second.usedCount??extraFrames.length;
   secondMessage='Semakan tambahan · '+secondCount+' imej · '+second.model;
 }catch(e){secondMessage='Semakan tambahan gagal. Keputusan pertama dikekalkan. '+e.message}
}else secondMessage='Satu semakan sahaja. Tiada sampel tambahan yang mencukupi atau kebenaran telah ditarik balik.';
Object.assign(r,{secondModel:null,secondFallback:false},a,{method:10,duration:result.duration,motion:null,fromAI:true,stops:a.stopKnown===true?a.aiMarks.length:null,autoStops:a.stopKnown===true,sampleCount:(a.usedCount??frames.length)+secondCount,secondMessage:(light?"Mod ringan · ":"")+secondMessage,skipped:result.skipped||0});
tell('Cadangan AI tersedia untuk semakan.');review()}catch(e){const message=stage==='video'?(e.videoMessage||'Sampel video gagal disediakan. Cuba semula dengan halaman aktif.'):e.message||'Sambungan terputus.';review();tell(message+' Video masih tersedia untuk semakan manual.')}finally{busy=false;buttons('idle');$('camera').disabled=$('upload').disabled=false}};
function selectScore(s){return [null,1,0].map(x=>'<option value="'+(x??'')+'" '+(x===s?'selected':'')+'>'+({null:'— Semak video',1:'1 — Konsisten',0:'0 — Tidak dipenuhi'}[x])+'</option>').join('')}
function review(){
 if(r.method===10){
   if(url&&!r.duration&&Number.isFinite(v.duration))r.duration=v.duration;
   applyReview(r)
 }
 v.pause();let k=0;const body=$('reviewBody');body.innerHTML='<p id="reviewMsg" role="status"></p><small>RUBRIK DRAF · SEMAKAN PENSYARAH</small><h2>'+esc(r.name)+'</h2><p>'+esc([r.matric,r.group,r.date,r.assessor,r.pool+' m'].join(' · '))+'</p><p class="tag">'+esc(r.status==='Disahkan'?'Disahkan':r.fromAI?'Markah analisis AI untuk rujukan Pensyarah/Murid':'Penilaian manual — Belum Disahkan')+'</p>'+'<section id="overview"></section>'+(url?'<video id="replay" controls playsinline src="'+esc(url)+'"></video><label>Kelajuan semakan<select id="speed"><option value="1">1×</option><option value="0.75">0.75×</option><option value="0.5">0.5×</option><option value="0.25">0.25×</option></select></label>'+(r.sampleCount?'<p>'+esc(r.sampleCount)+' imej dianalisis oleh Gemini.</p>':'')+'':'<p>Video tidak tersedia pada peranti ini.</p>')+'<p class="muted">1 jika konsisten, 0 jika jelas tidak dipenuhi. Tanda — bermaksud bukti perlu disemak dan tiada markah diberikan. Endurance menggunakan bilangan berhenti yang dicadangkan atau disunting.</p><label>Status ujian<select id="reviewStatus"><option value="yes">Lengkap 50 meter</option><option value="no">Tidak tamat</option></select></label>'+names.map((n,i)=>'<details><summary>'+n+' · <span id="score'+i+'"></span></summary>'+(i===4?'<p>Satu tempoh rehat dikira sekali sehingga renangan disambung. Pusingan biasa dan sentuhan penamat dikecualikan.</p><p>Tanda pensyarah: '+(r.marks.map(time).join(', ')||'Tiada tanda')+'</p><p>Cadangan AI: '+(r.fromAI?((r.aiMarks||[]).map(time).join(', ')||'Tiada cadangan'):'Belum dianalisis')+'</p><label>Bilangan berhenti (boleh disunting)<input type="number" min="0" step="1" id="stops" placeholder="Masukkan 0 jika tiada" value="'+esc(r.stops)+'"></label>':(i===2?'<p>Pernafasan satu sisi diterima.</p>':'')+(r.method===10?ledger(r,i):rubric[n].map(label=>{const j=k++,x=r.criteria[j];return '<label>'+label+'<select data-score="'+j+'">'+selectScore(x.score)+'</select></label><label>Sebab atau pemerhatian<input data-reason="'+j+'" value="'+esc(x.reason)+'"></label>'+((x.times??(x.time!=null?[x.time]:[])).map(t=>'<button type="button" class="soft" data-jump="'+Number(t)+'">Lihat bukti · '+Number(t).toFixed(3)+' s</button>').join(''))}).join('')))+'<label>Pemerhatian dan implikasi teknik<textarea data-note="'+i+'">'+esc(r.notes[i])+'</textarea></label><label>Cadangan latihan atau pembetulan<textarea data-drill="'+i+'">'+esc(r.drills[i])+'</textarea></label></details>').join('')+'<div id="coach"></div><label>Rumusan prestasi dan fokus sesi seterusnya<textarea id="summary">'+esc(r.summary)+'</textarea></label><h3 id="total"></h3><p role="status" id="feedback"></p><div class="actions"><button id="confirm">Sahkan dan Simpan</button><button id="draft" class="soft">Simpan draf</button><p id="saveHint"></p><button id="close" class="soft">Tutup</button></div>';
$('draft').textContent=r.updated?'Simpan perubahan sebagai draf':r.fromAI?'Simpan cadangan AI':'Simpan draf';
 $('saveHint').textContent='Buka Rekod → Edit penilaian untuk mengubah markah dan ulasan selepas menyimpan. Draf boleh disimpan walaupun bukti belum lengkap.';
if(r.method===10){
 const info=document.createElement('section');info.className='compare';
 info.innerHTML='<small>KONSISTENSI · RUBRIK DRAF</small><p>Cadangan AI boleh terus disimpan. Buka komponen untuk melihat bukti atau menyunting pemerhatian.</p><p>Setiap kriteria mendapat 1 jika sekurang-kurangnya 80% gerakan jelas betul, atau 0 jika kurang. Tanpa gerakan jelas, markah dikosongkan. Liputan terhad ditandakan. Semak rakaman penuh dan bilangan berhenti sebelum pengesahan akhir.</p>';
 $('reviewStatus').parentElement.before(info);
 const full=document.createElement('label');full.className='check';full.innerHTML='<input type="checkbox" id="whole">Saya telah menyemak seluruh rakaman dan merekodkan semua gerakan yang boleh dikenal pasti, termasuk kesalahan dan gerakan kabur.';
 $('total').after(full);
 $('whole').onchange=refresh;
 for(let i=0;i<4;i++)mount(r,i,refresh)
}
if($('speed')){
  if(r.method===10&&!r.duration){const current=r;const video=$('replay');video.addEventListener('durationchange',()=>{if(Number.isFinite(video.duration)&&!current.duration)current.duration=video.duration});video.addEventListener('loadedmetadata',()=>{if(video.duration===Infinity){video.currentTime=1e8;video.addEventListener('seeked',()=>video.currentTime=0,{once:true})}})}
  playback($('replay'));if(r.method===10)quickMark($('replay'));
  const host=document.createElement('section');
  $('speed').parentElement.after(host);
  if(r.skipped){const note=document.createElement('p');note.textContent=r.skipped+' sampel tidak boleh dibaca dan dilangkau. Semak video asal.';host.before(note)}
  if(r.fromAI){
 const diag=document.createElement('p');
 
 const unlinked=r.criteria.filter(c=>c.issue==='masa').length;
 diag.textContent=(r.secondMessage?r.secondMessage+' · ':'')+(unlinked?unlinked+' kriteria tanpa rujukan bingkai yang mencukupi. ':'')+'Buka setiap komponen untuk melihat sebab dan semak video.';
 host.before(diag)
}
  if(r.model){const info=document.createElement('p');info.className='tag';info.textContent=(r.fallback?'Model sandaran · ':'Model · ')+r.model;host.after(info)}
  $('speed').onchange=e=>$('replay').playbackRate=Number(e.target.value);
  body.querySelectorAll('[data-jump]').forEach(button=>button.onclick=()=>{
    const clip=$('replay');clip.pause();clip.currentTime=Number(button.dataset.jump);
    clip.scrollIntoView({block:'center'});
  });
}$('reviewStatus').value=r.finished;$('reviewStatus').onchange=e=>{r.finished=e.target.value;refresh()};body.oninput=e=>{const d=e.target.dataset,val=e.target.value;if(d.score!==undefined)r.criteria[d.score].score=val===''?null:Number(val);if(d.reason!==undefined)r.criteria[d.reason].reason=val;if(d.note!==undefined)r.notes[d.note]=val;if(d.drill!==undefined)r.drills[d.drill]=val;if(e.target.id==='stops')r.autoStops=false;if(e.target.id==='stops')r.stops=val!==''&&e.target.validity.valid?Number(val):null;if(e.target.id==='summary')r.summary=val;refresh()};$('close').onclick=()=>{closeReview();route()};$('draft').onclick=()=>save(false);$('confirm').onclick=()=>save(true);refresh();openReview()}
function componentLabel(record,index,score) {
  if (score !== null) return score+' / 5';
  if (index === 4) return '— / 5 · Semak bilangan berhenti';
  const criteria=record.criteria.slice(index*5,index*5+5);
  const earned=criteria.filter(c=>c.score===1).length;
  const assessed=criteria.filter(c=>c.score===0||c.score===1).length;
  return (assessed?earned:'—')+' / 5 sementara · '+(5-assessed)+' kriteria untuk semakan';
}
function totalLabel(record, reviewing=false) {
  const {parts,total}=scores(record);
  if(!reviewing && record.status==='Disahkan' && total!==null) return 'Jumlah akhir '+total+' / 25';
  const assessed=record.criteria.filter(c=>c.score===0 || c.score===1);
  const earned=assessed.reduce((sum,c)=>sum+c.score,0)+(parts[4]??0);
  if(record.finished==='no')return 'Tidak tamat — tiada jumlah akhir';
  const labels=['Jumlah sementara '+(assessed.length||parts[4]!==null?earned:'—')+' / 25'];
  if(assessed.length<20) labels.push((20-assessed.length)+' kriteria teknik untuk semakan');
  if(parts[4]===null) labels.push('Semak bilangan berhenti');
  return labels.join(' · ');
}
function refresh(){
 if(r.method===10){
  applyReview(r);
 }
 const s=scores(r);
 s.parts.forEach((x,i)=>$('score'+i).textContent=componentLabel(r,i,x));
 $('total').textContent=totalLabel(r,true);overview();$('confirm').disabled=r.finished!=='no'&&(s.parts.includes(null)||r.method===10&&(!$('whole').checked||r.series.some(rows=>rows.some(row=>!row.skip&&row.draft))))}
async function save(final){if(final&&$('confirm').disabled)return;if(final&&r.finished==='yes'&&scores(r).total===null)return;try{const record={...r,whole:!!$('whole')?.checked,updated:Date.now(),status:final?'Disahkan':'Draf'};await transaction(['records','videos'],'readwrite',t=>{t.objectStore('records').put(record);if(blob)t.objectStore('videos').put(blob,r.id)});closeReview();route();reset();location.hash='rekod';await list();tell('Keputusan disimpan pada peranti ini.')}catch{tell('Simpanan gagal. Semak ruang peranti dan cuba semula.')}}
function reset(){r=newSession();showClip(null);$('details').reset();$('date').value=today();$('finished').value='';$('consent').checked=false;$('capture').hidden=true;hint();buttons('idle')}
function renderList(){const q=$('search').value.toLowerCase().trim(),rows=entries.filter(x=>[x.name,x.matric,x.group].some(s=>s.toLowerCase().includes(q)));$('records').innerHTML=rows.map(x=>'<div class="record"><strong>'+esc(x.name)+'</strong> · '+esc(x.matric)+'<p>'+esc([x.group,x.date,x.status,totalLabel(x)].join(' · '))+'</p>'+['Edit penilaian','Cetak','Padam video','Padam keputusan'].map((s,i)=>'<button class="soft" data-id="'+esc(x.id)+'" data-op="'+i+'">'+s+'</button>').join('')+'</div>').join('')||'<p>Tiada rekod ditemui.</p>'}
$('search').oninput=renderList;
$('records').onclick=async e=>{if(busy){tell('Tunggu analisis selesai dahulu.');return}const {id,op}=e.target.dataset;if(!id)return;const x=entries.find(v=>v.id===id);try{if(op==='2'||op==='3'){if(!confirm(op==='2'?'Padam video sesi ini?':'Padam keputusan dan video sesi ini?'))return;await transaction(['records','videos'],'readwrite',t=>{t.objectStore('videos').delete(id);if(op==='3')t.objectStore('records').delete(id)});await list();tell('Pemadaman selesai.');return}if(op==='1'){report(x);return}if((blob||stream)&&!confirm('Tutup sesi semasa dan buka rekod ini?'))return;reset();r=structuredClone(x);for(const [key] of fields)$(key).value=r[key];$('finished').value=r.finished;hint();showClip(await transaction(['videos'],'readonly',t=>t.objectStore('videos').get(id)));review()}catch{tell('Rekod tidak dapat dibuka. Cuba semula.')}};
function report(x){const s=scores(x);$('reviewBody').innerHTML='<h1>RenangAnalisis</h1><h2>Laporan individu</h2><p>'+esc([x.name,x.matric,x.group,x.date,x.assessor,x.pool+' m',x.status].join(' · '))+'</p><p>Rubrik draf untuk semakan pensyarah. 1 jika konsisten, 0 jika jelas tidak dipenuhi. Tanda — bermaksud bukti perlu disemak dan tiada markah diberikan. Endurance menggunakan bilangan berhenti yang dicadangkan atau disunting.</p>'+names.map((n,i)=>'<h3>'+n+' · '+componentLabel(x,i,s.parts[i])+'</h3>'+(i<4?rubric[n].map((c,j)=>{const a=x.criteria[i*5+j];return '<p>'+c+' — '+(a.score??'— Semak video')+' '+esc(a.reason)+(a.time!=null?' ('+time(a.time)+')':'')+'</p>'}).join(''):'<p>Berhenti: '+(x.stops??'Belum disemak')+'</p>')+'<p class="prose"><b>Pemerhatian</b> '+esc(x.notes[i]||'—')+'</p><p class="prose"><b>Latihan</b> '+esc(x.drills[i]||'—')+'</p>').join('')+coaching(x)+auditReport(x)+'<strong>'+totalLabel(x)+'</strong><p>'+esc(x.summary)+'</p><button id="print">Cetak laporan</button> <button id="dismiss">Tutup</button>';openReview(true);$('dismiss').onclick=()=>{closeReview();route()};$('print').onclick=()=>window.print()}
function download(data,name,type){const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)}
$('csv').onclick=()=>{const rows=[['Nama','Matrik','Kumpulan','Penilai','Tarikh','Kolam','Status ujian','Pengesahan',...names,'Jumlah','Berhenti','Ringkasan',...Object.values(rubric).flat()],...entries.map(x=>[...fields.map(([k])=>x[k]),x.finished==='yes'?'Lengkap 50 meter':'Tidak tamat',x.status,...scores(x).parts,x.status==='Disahkan'?scores(x).total:null,x.stops,x.summary,...csvAudit(x)])];download('\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n'),'RenangAnalisis.csv','text/csv;charset=utf-8')};
$('backup').onclick=()=>download(JSON.stringify({version:1,records:entries}),'RenangAnalisis-rekod.json','application/json');
function validMotion(m){
 if(m==null)return true;
 return Number.isInteger(m.frames)&&Number.isInteger(m.seen)&&[m.rows,m.strokes,m.rests,m.kicks].every(a=>Array.isArray(a)&&a.every(row=>Array.isArray(row)&&row.length<=6&&Number.isFinite(row[0])&&row.every(v=>v===null||Number.isFinite(v))));
}
function valid(x){return x&&validSeries(x)&&validMotion(x.motion)&&typeof x.id==='string'&&x.id.length>0&&fields.every(([k])=>typeof x[k]==='string'&&x[k].trim())&&['yes','no'].includes(x.finished)&&['Draf','Disahkan'].includes(x.status)&&Array.isArray(x.criteria)&&x.criteria.length===20&&x.criteria.every(c=>c&&[null,0,1].includes(c.score)&&typeof c.reason==='string'&&(c.times==null||Array.isArray(c.times)&&c.times.every(Number.isFinite))&&(c.time===null||Number.isFinite(c.time)))&&[x.notes,x.drills].every(a=>Array.isArray(a)&&a.length===5&&a.every(n=>typeof n==='string'))&&Array.isArray(x.marks)&&x.marks.every(Number.isFinite)&&(!x.aiMarks||Array.isArray(x.aiMarks)&&x.aiMarks.every(Number.isFinite))&&(x.stops===null||Number.isInteger(x.stops)&&x.stops>=0)&&typeof x.summary==='string'&&(x.status!=='Disahkan'||x.finished==='no'||scores(x).total!==null)}
$('restore').onchange=async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(data.version!==1||!Array.isArray(data.records)||!data.records.every(valid))throw Error();await list();const ids=new Set(entries.map(x=>x.id)),fresh=data.records.filter(x=>{if(ids.has(x.id))return false;ids.add(x.id);return true});await transaction(['records'],'readwrite',t=>fresh.forEach(x=>t.objectStore('records').add(x)));await list();tell(fresh.length+' sesi dipulihkan. Rekod sedia ada dikekalkan.')}catch{tell('Pemulihan gagal. Semak format fail sandaran dan ruang storan.')}e.target.value=''};
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});


