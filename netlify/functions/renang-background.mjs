import {handle} from '../../lib/analysis.mjs';
import {sah,stor,lokasi,bungkus} from '../../lib/keputusan.mjs';

export const config={method:'POST',background:true};
export default async function proses(request) {
  const origin=new URL(request.url).origin;
  if(request.headers.get('origin')!==origin)return;
  const {id,consent,frames}=await request.json();
  if(!sah(id)||consent!==true)return;
  const db=stor(), path=lokasi(id);
  if(await db.get(path))return;
  const req=new Request(origin+'/api/analyse',{method:'POST',headers:{origin},body:JSON.stringify({consent,frames})});
  const res=await handle(req,process.env,{});
  const body=await res.json();
  if(!res.ok&&!body.error)body.error='Sampel atau permintaan tidak sah. Semak video dan cuba semula.';
  await db.set(path,bungkus(id,body),{metadata:{created:Date.now()}});
}
