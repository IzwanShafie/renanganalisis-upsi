import {sah,stor,lokasi,bungkus} from '../../lib/keputusan.mjs';
export const config={path:'/api/bingkai',method:'POST'};
export default async function simpan(request){
  if(request.headers.get('origin')!==new URL(request.url).origin)return new Response(null,{status:403});
  if(!process.env.GEMINI_API_KEY)return new Response(null,{status:503});
  const {id,index,frames,consent}=await request.json();
  if(!sah(id)||consent!==true||!Number.isInteger(index)||index<0||index>=6||
     !Array.isArray(frames)||frames.length<1||frames.length>40||
     !frames.every(f=>Number.isFinite(f?.time)&&typeof f.data==='string'&&f.data.startsWith('/9j/')&&f.data.length<=60000)){
    return new Response(null,{status:400});
  }
  await stor().set(lokasi(id)+'-'+index,bungkus(id,frames),{metadata:{created:Date.now()}});
  return new Response(null,{status:204});
}
