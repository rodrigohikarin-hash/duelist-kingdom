import https from 'node:https';
import http from 'node:http';
import assert from 'node:assert/strict';
const base=new URL(process.argv[2]||'https://duel-arena-tcg-hikari.rodrigohikarin.chatgpt.site');
const local=process.argv.includes('--local-self-signed');
if(local&&base.hostname!=='127.0.0.1')throw Error('The local certificate option only accepts 127.0.0.1.');
const get=p=>new Promise((resolve,reject)=>{
 const url=new URL(p,base),client=url.protocol==='https:'?https:http;
 const req=client.get(url,{...(url.protocol==='https:'?{rejectUnauthorized:!local}:{})},r=>{let body='';r.on('data',c=>body+=c);r.on('end',()=>resolve({status:r.statusCode,location:r.headers.location,body}));});
 req.setTimeout(20000,()=>req.destroy(Error('Request timed out.')));req.on('error',reject);
});
let r=await get('/conta');assert.equal(r.status,200);assert.match(r.body,/id="googleLink"/);assert.match(r.body,/avalon-account\.js/);assert.doesNotMatch(r.body,/http-equiv=["']refresh/i);
r=await get('/conta.html');assert.equal(r.status,302);assert.equal(r.location,'/conta');
r=await get('/jogador');assert.equal(r.status,302);assert.ok(r.location.startsWith('/entrar?returnTo='));
r=await get('/jogador.html');assert.equal(r.status,302);assert.equal(r.location,'/jogador');
r=await get('/entrar');assert.equal(r.status,200);assert.match(r.body,/googleSignIn/);assert.match(r.body,/privacidade/);
r=await get('/api/avalon-me');assert.equal(r.status,401);
console.log('PASS: conta real, atalhos antigos sem ciclos, perfil exige sessão e APIs pessoais protegidas.');
