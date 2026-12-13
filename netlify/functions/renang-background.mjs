import {handle} from '../../lib/analysis.mjs';
import {sah,stor,lokasi,bungkus,buka} from '../../lib/keputusan.mjs';
export const config={method:'POST',background:true};
export default async function proses(request){
  const origin=new URL(request.url).origin;
  if(request.headers.get('origin')!==origin)return;
  const {id,consent,frames,parts,count}=await request.json();
  if(!sah(id)||consent!==true)return;
  const db=stor(), path=lokasi(id);
  if(await db.get(path))return;
  if(parts!==undefined&&(!Number.isInteger(parts)||parts<1||parts>6))return;
  const keys=Array.from({length:parts??0},(_,i)=>path+'-'+i);
  let body;
  try{
    const samples=keys.length?[]:frames;
    for(const key of keys){
      const value=await db.get(key);
      if(!value)throw Error();
      samples.push(...buka(id,value));
    }
    if(keys.length&&samples.length!==count)throw Error();
    const req=new Request(origin+'/api/analyse',{method:'POST',headers:{origin},body:JSON.stringify({consent,frames:samples})});
    const res=await handle(req,process.env,{});
    body=await res.json();
    if(!res.ok&&!body.error)body.error='Sampel tidak sah. Semak video dan cuba semula.';
  }catch{
    body={error:'Sampel tidak dapat diproses sepenuhnya. Cuba semula.'};
  }
  await db.set(path,bungkus(id,body),{metadata:{created:Date.now()}});
  await Promise.allSettled(keys.map(key=>db.delete(key)));
}
