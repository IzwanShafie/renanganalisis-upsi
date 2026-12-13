import {thirds,blank,checkSeries,applyReview,comparison} from './konsistensi.js';
import {rubric,names} from './rubric.js';
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const val=x=>x??'—';
const answer=x=>x===1?'Betul':x===0?'Salah':'Kabur';
const stamp=t=>t.toFixed(3)+' s';
const unit=['ayunan kaki','kayuhan tangan','kitaran nafas','kitaran kayuhan'];
const stats=(r,i,k)=>checkSeries(r.series[i],k,r.duration);
function counts(a){return a.good+' betul · '+a.bad+' salah · '+a.unknown+' kabur · '+a.pending+' tertunggak · '+a.excluded+' diketepikan'}
function evidence(r,i,k){
 const rows=r.series[i].filter(a=>!a.skip&&a.review&&a.review[k]!=null);
 if(!rows.length)return '';
 return '<details><summary>Cap masa betul dan salah</summary>'+rows.map(a=>'<button type="button" class="soft" data-watch="'+a.start+'">'+answer(a.review[k])+' · '+stamp(a.start)+'</button>').join(' ')+'</details>'
}
function hint(a){
 return a.level+(a.n<5?' · '+a.n+'/5 pemerhatian minimum':'')+(a.missing.length?' · Kurang bukti di '+a.missing.join(', '):'');
}
export function breakdown(r,i){
 return rubric[names[i]].map((q,k)=>{
 const a=stats(r,i,k),c=r.criteria[i*5+k];
 return '<article class="criterion"><b>'+(k+1)+'. '+q+'</b><p>'+counts(a)+'</p><strong>'+a.percent+' · AI '+val(c.aiScore)+' / 1 · Pensyarah '+val(c.score)+' / 1</strong><p>'+hint(a)+'</p>'+evidence(r,i,k)+'</article>'
 }).join('')
}
export function ledger(r,i){
 return '<section class="ledger" id="ledger'+i+'"><p>Unit semakan · Satu '+unit[i]+'. Gunakan selang masa yang berasingan.</p><div class="stat"></div><div class="log"></div><details class="entry"><summary>Tambah pemerhatian pensyarah</summary><div class="times">'+['Mula','Akhir'].map((name,k)=>'<label>'+name+' (s)<input type="number" step="0.001" min="0"><button type="button" class="soft" data-stamp="'+k+'">Masa video</button></label>').join('')+'</div><button type="button" data-add>Tambah selang</button></details><p role="status" class="warn"></p></section>'
}
export function mount(r,i,refresh){
 const root=document.getElementById('ledger'+i),rows=r.series[i],video=document.getElementById('replay');
 const log=root.querySelector('.log'),warn=root.querySelector('.warn');
 const fields=root.querySelectorAll('.times input');
 function update(){document.getElementById('whole').checked=false;applyReview(r);root.querySelector('.stat').innerHTML=breakdown(r,i);refresh()}
 function jump(t){if(!video)return;video.pause();video.currentTime=t;video.scrollIntoView({block:'center'})}
 function render(){
 log.replaceChildren();
 const progress=document.createElement('p');
 progress.textContent=rows.length?rows.length+' selang masa untuk semakan':'Tiada pemerhatian. Tambah selang berdasarkan rakaman.';
 log.append(progress);
 for(const row of rows){
   const box=document.createElement('details');box.className='entry';
   const summary=document.createElement('summary');box.append(summary);
   const title=()=>{summary.textContent=stamp(row.start)+' – '+stamp(row.end)+' · '+(row.skip?'Diketepikan':row.review?'Disemak':row.conflict?'Bertindih · Semak':'Perlu semakan')};
   title();
   const form=document.createElement('div');box.append(form);
   form.innerHTML='<p>'+esc(row.note)+'</p>'+(row.conflict?'<p>Selang bertindih dikira sekali. Jika ada lebih satu gerakan, ketepikan dan tambah selang berasingan.</p>':'')+
    (video?'<div class="actions">'+row.refs.map(t=>'<button type="button" class="soft" data-time="'+t+'">'+stamp(t)+'</button>').join('')+'</div>':'')+
    rubric[names[i]].map((q,k)=>'<label>'+q+(row.ai?' <small>AI · '+answer(row.ai[k])+'</small>':'')+'<select aria-label="'+esc(q)+'"><option value="">Kabur / tiada bukti</option><option value="1">Betul</option><option value="0">Salah</option></select></label>').join('')+
    '<label>Catatan pensyarah<textarea>'+esc(row.comment)+'</textarea></label><div class="actions"><button type="button" data-ok>Sahkan pemerhatian</button><button type="button" class="soft" data-skip>'+(row.ai?'Ketepikan':'Buang selang')+'</button></div><p role="status"></p>';
   form.querySelectorAll('[data-time]').forEach(b=>b.onclick=()=>jump(+b.dataset.time));
   const selects=[...form.querySelectorAll('select')],note=form.querySelector('textarea');
   const status=form.lastElementChild;
   function edit(){
     row.draft=selects.map(s=>s.value===''?null:Number(s.value));row.review=null;row.skip=false;
     row.comment=note.value;status.textContent='Perubahan belum disahkan.';title();update()
   }
   selects.forEach((s,k)=>{s.value=(row.draft||row.review||row.ai||blank())[k]??'';s.onchange=edit});
   note.oninput=edit;
   form.querySelector('[data-ok]').onclick=()=>{
     const values=selects.map(s=>s.value===''?null:Number(s.value));
     if(values.includes(0)&&!note.value.trim()){status.textContent='Nyatakan kesalahan yang jelas pada selang ini.';return}
     row.review=values;row.draft=null;row.comment=note.value;row.skip=false;title();update();box.open=false
   };
   form.querySelector('[data-skip]').onclick=()=>{
     if(row.ai){
       if(!note.value.trim()){status.textContent='Catat sebab diketepikan, contohnya gerakan berulang atau bukan sasaran.';return}
       row.comment=note.value;row.skip=true;row.review=null;row.draft=null;box.open=false;title();update()
     }else{rows.splice(rows.indexOf(row),1);render();update()}
   };
   log.append(box)
 }
 }
 root.addEventListener('click',event=>{const t=event.target.dataset.watch;if(t!=null)jump(Number(t))});
 root.querySelectorAll('[data-stamp]').forEach(b=>b.onclick=()=>{
   if(!video){warn.textContent='Video tiada pada peranti ini.';return}
   video.pause();fields[+b.dataset.stamp].value=video.currentTime.toFixed(3)
 });
 root.querySelector('[data-add]').onclick=()=>{
   const [start,end]=[...fields].map(input=>input.valueAsNumber);
   if(!(start>=0&&end>start&&end<=r.duration+.001)){warn.textContent='Semak masa mula dan akhir dalam tempoh video '+stamp(r.duration)+'.';return}
   if(rows.some(row=>!row.skip&&row.start<end&&start<row.end)){warn.textContent='Masa bertindih. Semak atau ketepikan selang lama dahulu.';return}
   const row={start,end,refs:[start,end],ai:null,comment:'',note:'Pemerhatian manual',review:null,skip:false};
   rows.push(row);rows.sort((a,b)=>a.start-b.start);warn.textContent='';fields.forEach(f=>f.value='');
   render();update();const el=log.querySelectorAll('details')[rows.indexOf(row)];el.open=true;el.scrollIntoView({block:'start'})
 };
 render();update()
}
export function auditReport(r){
 if(r.method!==10)return '';
 return '<h2>Semakan konsistensi</h2><p>'+comparison(r)+'</p><p>Ambang draf 80%. Peratusan merujuk gerakan jelas yang disemak dalam video. Turutan nilai mengikut lima kriteria setiap komponen.</p>'+r.series.map((rows,i)=>'<h3>'+names[i]+'</h3>'+breakdown(r,i)+rows.map(a=>'<p>'+stamp(a.start)+' – '+stamp(a.end)+' · '+(a.ai?'AI '+a.ai.map(answer).join(', '):'Manual')+' · '+(a.skip?'Diketepikan':a.review?'Pensyarah '+a.review.map(answer).join(', '):'Tertunggak')+' · '+esc(a.note)+' '+esc(a.comment)+'</p>').join('')).join('')
}
export function csvAudit(r){
 if(r.method!==10)return Array(20).fill('');
 return r.criteria.map((c,j)=>{
   const a=stats(r,Math.floor(j/5),j%5);
   return counts(a)+' | '+a.percent+' | '+hint(a)+' | AI '+val(c.aiScore)+' | Pensyarah '+val(c.score)
 })
}
export function quickMark(video){
 const bar=document.createElement('div');bar.className='quick';
 bar.innerHTML='<label>Catat pergerakan<select>'+names.slice(0,4).map((n,i)=>'<option value="'+i+'">'+n+'</option>').join('')+'</select></label><div class="actions"><button type="button">Tanda mula</button><button type="button" class="soft" disabled>Tanda akhir</button></div><p role="status"></p>';
 video.closest('.trackView').after(bar);
 const select=bar.querySelector('select'),[start,end]=bar.querySelectorAll('button'),note=bar.querySelector('p');
 select.onchange=()=>{end.disabled=true;note.textContent=''};
 start.onclick=()=>{
   const root=document.getElementById('ledger'+select.value);
   root.querySelector('.times input').value=video.currentTime.toFixed(3);end.disabled=false;
   note.textContent='Mula pada '+stamp(video.currentTime)+'. Mainkan video hingga hujung gerakan.';
 };
 end.onclick=()=>{
   video.pause();
   const root=document.getElementById('ledger'+select.value);
   root.querySelectorAll('.times input')[1].value=video.currentTime.toFixed(3);
   root.closest('details').open=true;
   const add=root.querySelector('[data-add]');add.closest('details').open=true;add.click();
   if(root.querySelector('.warn').textContent){note.textContent=root.querySelector('.warn').textContent;return}
   end.disabled=true;note.textContent='Selang ditambah. Semak lima kriteria sebelum mengesahkan.';
 };
}
