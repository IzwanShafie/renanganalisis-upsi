// A row is one cycle for one component. No frame, pose estimate or model score is a vote.
export const thirds=['Awal','Tengah','Akhir'];
export const blank=()=>[null,null,null,null,null];
export function checkSeries(cycles,k,duration,ai=false,direct=false){
  const visible=[],zones=new Set();
  let unknown=0,pending=0,excluded=0;
  for(const row of cycles){
    if(ai&&!row.ai)continue;
    if((ai||row.proposed)&&row.conflict&&row.ai[k]==null){pending++;continue}
    if(!ai&&row.skip){excluded++;continue}
    if(!ai&&!row.review){pending++;continue}
    const values=ai?row.ai:row.review;
    if(!values||![1,0].includes(values[k])){unknown++;continue}
    if(!(duration>0&&row.start>=0&&row.end<=duration+.001&&row.start<row.end)){pending++;continue}
    visible.push(row);
    zones.add(Math.min(2,Math.floor((row.start+row.end)*1.5/duration)));
  }
  const n=visible.length;
  const good=visible.filter(r=>(ai?r.ai:r.review)[k]===1).length;
  const missing=thirds.filter((_,i)=>!zones.has(i));
  const enough=n>=5&&!missing.length&&!pending;
  // If occluded cycles could move the result across the threshold, withhold it.
  const score=direct?(n?Number(5*good>=4*n):null):!enough?null:5*good>=4*(n+unknown)?1:5*(good+unknown)<4*(n+unknown)?0:null;
  const level=direct&&n&&(!enough||unknown)?'Cadangan berdasarkan sampel terhad':pending?'Semakan tertunggak':!enough?'Bukti terhad':score===null?'Bukti tidak muktamad':unknown?'Sederhana':'Kukuh';
  return {n,good,bad:n-good,unknown,pending,excluded,missing,level,score,
    percent:!ai&&n?(100*good/n).toLocaleString('ms-MY',{maximumFractionDigits:2})+'%':'—'};
}
export function activeRows(r,i){
 return r.series[i].map(row=>r.fromAI&&row.ai&&!row.skip&&!row.review&&!row.draft?{...row,review:row.ai,proposed:true}:row);
}
export function applyReview(r){
 if(r.method!==10)return;
 for(let i=0;i<20;i++){
   const seq=activeRows(r,Math.floor(i/5)),k=i%5,c=r.criteria[i];
   c.aiScore=checkSeries(seq,k,r.duration,true,!!r.fromAI).score;
   c.score=checkSeries(seq,k,r.duration,false,!!r.fromAI).score;
 }
}
export function overlap(a,b){return a.start<b.end&&b.start<a.end}
export function mergeSeries(rows){
 const sorted=structuredClone(rows).sort((a,b)=>a.start-b.start||a.end-b.end),out=[];
 for(const row of sorted){
   const last=out.at(-1);
   if(!last||!overlap(last,row)){out.push(row);continue}
   // The two passes may describe the same movement or only part of it.
   last.end=Math.max(last.end,row.end);
   last.conflict=true;
   last.refs=[...new Set([...last.refs,...row.refs])].sort((a,b)=>a-b);
   last.ai=last.ai.map((v,i)=>v===row.ai[i]?v:null);
   last.note+=' / '+row.note;
 }
 return out;
}
export function validSeries(r){
 if(r.method!==10)return r.method==null;
 if(!Number.isFinite(r.duration)||r.duration<0||!Array.isArray(r.series)||r.series.length!==4)return false;
 const vector=x=>x===null||Array.isArray(x)&&x.length===5&&x.every(v=>[null,0,1].includes(v));
 return r.series.every(rows=>Array.isArray(rows)&&rows.every((a,i)=>a&&Number.isFinite(a.start)&&Number.isFinite(a.end)&&a.start>=0&&a.end>a.start&&a.end<=r.duration+.001&&(a.skip||rows.slice(0,i).every(b=>b.skip||b.end<=a.start))&&vector(a.ai)&&vector(a.review)&&vector(a.draft??null)&&typeof a.note==='string'&&typeof a.comment==='string'&&typeof a.skip==='boolean'&&Array.isArray(a.refs)&&a.refs.every(v=>Number.isFinite(v)&&v>=a.start&&v<=a.end)));
}
