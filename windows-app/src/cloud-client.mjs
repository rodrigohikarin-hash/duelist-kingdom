/* HTTPS somente, sem redirecionar a chave para outro destino. Falhas de rede
 * não são interpretadas como uma loja vazia nem repetem lançamentos. */
export async function cloudRequest(config,method,body,options={}) {
  let url;
  try { url=new URL(config.url); } catch { throw Error('Informe a URL HTTPS do website Avalon.'); }
  if((url.protocol!=='https:' && !(options.allowLocal && url.protocol==='http:' && url.hostname==='127.0.0.1')) ||
      url.username||url.password||url.search||url.hash||url.pathname!=='/') throw Error('Use somente a origem HTTPS do website, sem caminho ou parâmetros.');
  if(typeof config.token!=='string'||!/^av_[a-f0-9]{64}$/.test(config.token)) throw Error('Chave de conexão inválida. Gere uma chave no website.');
  let response;
  try {
    response=await fetch(new URL('/api/sync',url),{method,redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  } catch { throw Error('Não foi possível conectar ao website. Os dados locais foram preservados.'); }
  if(Number(response.headers.get('content-length'))>9_000_000) throw Error('Resposta online excedeu o limite.');
  let size=0;const chunks=[];
  if(response.body) for await(const chunk of response.body) {
    size+=chunk.length;if(size>9_000_000){await response.body.cancel().catch(()=>{});throw Error('Resposta online excedeu o limite.');}chunks.push(chunk);
  }
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('O website não retornou dados Avalon válidos.');}
  if(!response.ok)throw Object.assign(Error(data.error||'Acesso online recusado.'),{status:response.status});
  return data;
}
