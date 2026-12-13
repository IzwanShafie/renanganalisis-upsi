// Use disjoint frame indices. Reserve local sequences around optional lecturer cues.
export function plan(rows,duration,cues=[],strokes=[]){
  const unique=[],seen=new Set();
  for(const row of rows){
    const time=+row.t.toFixed(3);
    if(!seen.has(time)){seen.add(time);unique.push(row)}
  }
  const main=new Set(),extra=new Set();
  const n=unique.length;
  function spread(list,k,set){
    k=Math.min(list.length,k);
    for(let i=0;i<k;i++)set.add(list[Math.floor((i+.5)*list.length/k)]);
  }
  spread(unique,Math.min(240,Math.max(2,Math.ceil(duration*7),Math.ceil(n/2))),main);
  if(n-main.size<8&&n<=240)spread(unique,n,main);
  const available=unique.filter(f=>!main.has(f));
  const centers=cues.filter(Number.isFinite).slice(0,6);
  // A stroke is a sampling cue only, never evidence of inhalation.
  for(let i=0;i<8;i++){
    const mid=duration*(i+.5)/8;
    const near=strokes.filter(x=>Math.abs(x[0]-mid)<duration/16).sort((a,b)=>Math.abs(a[0]-mid)-Math.abs(b[0]-mid));
    const center=near[0]?.[0]??mid;
    if(!centers.some(t=>Math.abs(t-center)<1.8))centers.push(center)
  }
  for(const center of centers){
    const window=available.filter(f=>Math.abs(f.t-center)<=1.35&&!extra.has(f));
    spread(window,Math.min(240-extra.size,cues.includes(center)?36:26),extra);
  }
  spread(available.filter(f=>!extra.has(f)),240-extra.size,extra);
  return {main,extra}
}
export function combine(first,next){
  const criteria=first.criteria.map((a,i)=>{
    const b=next.criteria[i];
    if(a.score==null)return b.score==null?(i>=10&&i<=14?b:a):b;
    if(b.score==null)return a;
    const times=[...new Set([...a.times,...b.times])].sort((x,y)=>x-y);
    if(a.score!==b.score)return {score:null,time:times[0],times,issue:'conflict',reason:'Bukti bercanggah. Semak kedua-dua urutan. 1) '+a.reason+' 2) '+b.reason};
    return {...a,times,time:times[0]};
  });
  const notes=[],drills=[];
  for(let i=0;i<5;i++){
    const group=criteria.slice(i*5,i*5+5);
    const more=i<4&&group.some((c,j)=>c.score!=null&&first.criteria[i*5+j].score==null);
    const conflict=group.some(c=>c.issue==='conflict');
    notes.push(conflict?'Semak urutan yang bercanggah sebelum mengesahkan.':more?next.notes[i]:first.notes[i]);
    drills.push(conflict?'':more?next.drills[i]:first.drills[i])
  }
  const changed=criteria.some((c,i)=>c.score!==first.criteria[i].score);
  const summary=changed?'Dua semakan video. '+criteria.filter(c=>c.score!=null).length+' daripada 20 kriteria mempunyai bukti untuk cadangan. '+notes.slice(0,4).join(' '):first.summary;
  return {...first,criteria,notes,drills,summary,secondModel:next.model,secondFallback:next.fallback};
}