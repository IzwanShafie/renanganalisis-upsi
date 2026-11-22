const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function analisisLatar(frames,maklum){
  const id=crypto.randomUUID();
  const headers={'Content-Type':'application/json'};
  const body=JSON.stringify({id,consent:true,frames});
  if(body.length>180000)throw Error('Sampel terlalu besar. Cuba video dengan resolusi lebih rendah.');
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
