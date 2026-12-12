const limits = { photo: 2 * 1024 * 1024, cover: 4 * 1024 * 1024 };
const json = (data, status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export function imageDimensions(bytes,type) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(type==='image/png' && bytes.length>=33 && [137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n) && String.fromCharCode(...bytes.slice(12,16))==='IHDR') return [view.getUint32(16),view.getUint32(20)];
  if(type==='image/jpeg' && bytes.length>=4 && bytes[0]===255 && bytes[1]===216 && bytes.at(-2)===255 && bytes.at(-1)===217) {
    for(let pos=2;pos+4<bytes.length;) {
      if(bytes[pos++]!==255)return null;
      while(bytes[pos]===255)pos++;
      const marker=bytes[pos++];if(marker===0xda||marker===0xd9)return null;
      if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;
      if(pos+2>bytes.length)return null;const length=view.getUint16(pos);
      if(length<2||pos+length>bytes.length)return null;
      if([0xc0,0xc1,0xc2].includes(marker)&&length>=8)return [view.getUint16(pos+5),view.getUint16(pos+3)];
      pos+=length;
    }
  }
  return null;
}
async function boundedBytes(request,limit){
  if(Number(request.headers.get('content-length'))>limit)throw Object.assign(Error('A imagem excede o tamanho permitido.'),{status:413});
  const reader=request.body?.getReader();if(!reader)throw Error('Escolha uma imagem.');
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Object.assign(Error('A imagem excede o tamanho permitido.'),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
}
export async function playerProfileMedia(bucket,request,slot){
  try{
    const user=request.headers.get('oai-authenticated-user-id');
    if(!user)return json({error:'Entre na sua conta para editar o perfil.'},401);
    if(!bucket)return json({error:'O armazenamento de imagens está indisponível. Tente novamente.'},503);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user))),b=>b.toString(16).padStart(2,'0')).join('');
    const key=s=>`player-profiles/${hash}/${s}`;
    if(!slot&&request.method==='GET'){
      const [photo,cover]=await Promise.all(['photo','cover'].map(s=>bucket.head(key(s))));
      return json({photo:photo?`/api/player-profile/photo?v=${encodeURIComponent(photo.etag)}`:null,cover:cover?`/api/player-profile/cover?v=${encodeURIComponent(cover.etag)}`:null});
    }
    if(!Object.hasOwn(limits,slot))return json({error:'Imagem não encontrada.'},404);
    if(request.method==='GET'){
      const object=await bucket.get(key(slot));if(!object)return json({error:'Imagem não encontrada.'},404);
      return new Response(object.body,{headers:{'Content-Type':object.httpMetadata?.contentType||'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
    }
    if(!['PUT','DELETE'].includes(request.method))return json({error:'Método não permitido.'},405);
    const url=new URL(request.url);
    if(request.headers.get('origin')!==url.origin||request.headers.get('x-profile-edit')!=='1')return json({error:'Solicitação não permitida.'},403);
    if(request.method==='DELETE'){await bucket.delete(key(slot));return json({saved:true,url:null});}
    const type=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    if(!['image/jpeg','image/png'].includes(type))return json({error:'Envie uma imagem JPEG ou PNG.'},415);
    const bytes=await boundedBytes(request,limits[slot]);const dimensions=imageDimensions(bytes,type);
    if(!dimensions||dimensions.some(n=>n<32||n>8192)||dimensions[0]*dimensions[1]>24000000)return json({error:'Imagem inválida. Use JPEG ou PNG de até 24 megapixels.'},400);
    const object=await bucket.put(key(slot),bytes,{httpMetadata:{contentType:type}});
    return json({saved:true,url:`/api/player-profile/${slot}?v=${encodeURIComponent(object.etag)}`});
  }catch(error){return json({error:error.status===413?error.message:'Não foi possível salvar a imagem. Tente novamente.'},error.status||400);}
}
