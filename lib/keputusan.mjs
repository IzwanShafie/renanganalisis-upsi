import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const tempoh = 30 * 60 * 1000;
export const sah = id => typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
export const stor = () => getStore({name:'renanganalisis-sementara',consistency:'strong'});
export const lokasi = id => createHash('sha256').update('lokasi:'+id).digest('hex');
const key = id => createHash('sha256').update('kunci:'+id).digest();

export function bungkus(id, result) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(id),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(result),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');
}
export function buka(id, value) {
  const data=Buffer.from(value,'base64');
  const decipher=createDecipheriv('aes-256-gcm',key(id),data.subarray(0,12));
  decipher.setAuthTag(data.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8'));
}
