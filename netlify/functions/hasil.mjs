import {sah,stor,lokasi,buka,tempoh} from '../../lib/keputusan.mjs';
export const config={path:'/api/hasil',method:['POST','DELETE']};
export default async function hasil(request){
  const reply=(v,s)=>Response.json(v,{status:s,headers:{'Cache-Control':'no-store'}});
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply({},403);
  const {id}=await request.json();
  if(!sah(id))return reply({},400);
  const db=stor(), path=lokasi(id);
  if(request.method==='DELETE'){await db.delete(path);return reply({},200)}
  const entry=await db.getWithMetadata(path);
  if(!entry)return reply({pending:true},202);
  if(Date.now()-entry.metadata.created>tempoh){await db.delete(path);return reply({error:'Tempoh mengambil keputusan tamat.'},410)}
  return reply(buka(id,entry.data),200);
}
