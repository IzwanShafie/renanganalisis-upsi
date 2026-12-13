const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function analisisLatar(frames,maklum){
  const id=crypto.randomUUID();
  const headers={'Content-Type':'application/json'};
  const parts=Math.ceil(frames.length/40);
  for(let index=0;index<parts;index++){
    maklum('Menghantar sampel '+(index+1)+' daripada '+parts+' bahagian…');
    const batch=frames.slice(index*40,index*40+40);
    const upload=await fetch('/api/bingkai',{method:'POST',headers,
      body:JSON.stringify({id,index,consent:true,frames:batch}),signal:AbortSignal.timeout(60000)});
    if(upload.status!==204)throw Error('Penghantaran sampel gagal (HTTP '+upload.status+'). Cuba semula.');
  }
  const body=JSON.stringify({id,consent:true,parts,count:frames.length});
  const start=await fetch('/.netlify/functions/renang-background',{method:'POST',headers,body});
  if(start.status!==202)throw Error('Netlify belum menerima tugas latar belakang (HTTP '+start.status+'). Semak deploy dan sokongan Background Functions.');
  const end=Date.now()+16*60*1000;
  while(Date.now()<end){
    maklum('Gemini sedang menganalisis. Kekalkan halaman ini terbuka. Video hanya dihantar sebagai sampel bingkai.');
    await pause(7000);
    let res;
    try{res=await fetch('/api/hasil',{method:'POST',headers,body:JSON.stringify({id}),signal:AbortSignal.timeout(15000)})}catch{continue}
    if(res.status===202||res.status>=500)continue;
    if(!res.ok)throw Error('Keputusan tidak dapat diambil (HTTP '+res.status+').');
    const data=await res.json();
    if(!data.error&&!Array.isArray(data.criteria))throw Error('Jawapan pelayan tidak lengkap.');
    fetch('/api/hasil',{method:'DELETE',headers,body:JSON.stringify({id})}).catch(()=>{});
    if(data.error)throw Error(data.error);
    return data;
  }
  throw Error('Tempoh pemprosesan latar belakang tamat. Simpan draf dan semak log fungsi renang-background.');
}
