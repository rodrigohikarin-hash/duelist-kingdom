import {test} from 'node:test';
import assert from 'node:assert/strict';
import {playerProfileMedia,imageDimensions} from '../lib/player-profile-media.mjs';
const origin='https://avalon.test';
function req(method='GET',slot='',user='player-a',body,extra={}){return new Request(`${origin}/api/player-profile${slot?'/'+slot:''}`,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),origin,'x-profile-edit':'1','content-type':'image/png',...extra},...(body?{body}:{})});}
function png(w=512,h=512){const b=new Uint8Array(40);b.set([137,80,78,71,13,10,26,10]);b.set([73,72,68,82],12);const v=new DataView(b.buffer);v.setUint32(16,w);v.setUint32(20,h);return b;}
function bucket(){const entries=new Map();return {entries,async head(k){return entries.get(k)||null;},async get(k){return entries.get(k)||null;},async put(k,body,options){const obj={etag:crypto.randomUUID(),body, ...options};entries.set(k,obj);return obj;},async delete(k){entries.delete(k);}};}
test('Imagens de perfil: autenticação, isolamento, gravação e remoção independente',async()=>{
  const b=bucket();assert.equal((await playerProfileMedia(b,req('GET','',''))).status,401);
  assert.equal((await playerProfileMedia(null,req())).status,503);
  assert.deepEqual(await (await playerProfileMedia(b,req())).json(),{photo:null,cover:null});
  for(const slot of ['photo','cover'])assert.equal((await playerProfileMedia(b,req('PUT',slot,'player-a',png()),slot)).status,200);
  const mine=await (await playerProfileMedia(b,req())).json();assert.match(mine.photo,/^\/api\/player-profile\/photo\?v=/);assert.ok(mine.cover);
  assert.deepEqual(await (await playerProfileMedia(b,req('GET','','player-b'))).json(),{photo:null,cover:null});
  assert.equal((await playerProfileMedia(b,req('GET','photo','player-b'),'photo')).status,404);
  const photo=await playerProfileMedia(b,req('GET','photo'),'photo');assert.equal(photo.headers.get('content-type'),'image/png');assert.equal(photo.headers.get('cache-control'),'private, no-store');assert.equal(photo.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await playerProfileMedia(b,req('DELETE','photo'),'photo')).status,200);
  const after=await (await playerProfileMedia(b,req())).json();assert.equal(after.photo,null);assert.ok(after.cover);
});
test('Imagens de perfil: origem, formato, limite de bytes e dimensões',async()=>{
  const b=bucket();
  assert.equal((await playerProfileMedia(b,req('PUT','photo','player-a',png(),{origin:'https://other.test'}),'photo')).status,403);
  assert.equal((await playerProfileMedia(b,req('PUT','photo','player-a',png(),{'x-profile-edit':''}),'photo')).status,403);
  assert.equal((await playerProfileMedia(b,req('PUT','photo','player-a',png(),{'content-type':'image/svg+xml'}),'photo')).status,415);
  assert.equal((await playerProfileMedia(b,req('PUT','photo','player-a',new Uint8Array(2*1024*1024+1)),'photo')).status,413);
  for(const bytes of [png(10,10),png(8000,8000),new TextEncoder().encode('not an image')])assert.equal((await playerProfileMedia(b,req('PUT','photo','player-a',bytes),'photo')).status,400);
  assert.equal((await playerProfileMedia(b,req('PUT','bad','player-a',png()),'bad')).status,404);
  assert.equal(b.entries.size,0);
  assert.deepEqual(imageDimensions(png(1536,512),'image/png'),[1536,512]);
  assert.equal(imageDimensions(png(),'image/jpeg'),null);
});
