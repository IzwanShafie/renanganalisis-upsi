import {mergeSeries} from './konsistensi.js';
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
 if(!first.series||!next.series)throw Error('Versi pelayan berbeza. Muat semula.');
 const series=first.series.map((list,i)=>mergeSeries([...list,...next.series[i]]));
 const join=k=>first[k].map((x,i)=>[...new Set([x,next[k][i]].filter(Boolean))].join('\n\n'));
 // Never count one rest twice across passes. Prefer the complete primary assessment.
 const selected=first.stopKnown?first:next.stopKnown?next:first;
 const aiMarks=selected.aiMarks;
 return {...first,series,stopKnown:selected.stopKnown===true,notes:join('notes'),drills:join('drills'),aiMarks,summary:[...new Set([first.summary,next.summary].filter(Boolean))].join('\n\n'),secondModel:next.model,secondFallback:next.fallback}
}
