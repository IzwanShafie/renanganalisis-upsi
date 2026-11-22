import {stor,tempoh} from '../../lib/keputusan.mjs';
export const config={schedule:'@hourly'};
export default async function bersih(){
  const db=stor();
  for await(const page of db.list({paginate:true})){
    for(const item of page.blobs){
      const row=await db.getMetadata(item.key);
      if(row&&Date.now()-row.metadata.created>tempoh)await db.delete(item.key);
    }
  }
}
