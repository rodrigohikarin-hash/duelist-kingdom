import { timingSafeEqual, createHash } from 'node:crypto';
const tables = ['stores','store_members','tournaments','registrations','loyalty_ledger','shop_products','shop_wallets','shop_movements','store_invites','store_records'];
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const digest = value => createHash('sha256').update(value).digest();
// Temporary, server-secret protected operation. Disabled after publication.
export async function identityTransition({db,auth,bucket,env}, request) {
  const token = request.headers.get('x-avalon-transition') || '';
  if (!env.AVALON_TRANSITION_SECRET || !Number.isFinite(Number(env.AVALON_TRANSITION_EXPIRES)) || Date.now() >= Number(env.AVALON_TRANSITION_EXPIRES) ||
      !timingSafeEqual(digest(token),digest(env.AVALON_TRANSITION_SECRET))) return json({error:'Não encontrado.'},404);
  if(request.method!=='POST' || request.headers.get('origin')!==new URL(request.url).origin) return json({error:'Solicitação inválida.'},403);
  const body=await request.json();
  if(body.action==='backup') {
    const snapshot={createdAt:new Date().toISOString(),tables:{}};
    for(const table of tables) {
      const result=await db.prepare(`SELECT * FROM ${table} LIMIT 10001`).all();
      if(result.results.length>10000) return json({error:'Backup excede limite. Nenhum dado foi modificado.'},409);
      snapshot.tables[table]=result.results;
    }
    return json(snapshot);
  }
  if(body.action!=='migrate') return json({error:'Ação inválida.'},400);
  const session=await auth.api.getSession({headers:request.headers});
  if(!session || session.user.email.toLowerCase()!==env.AVALON_OWNER_EMAIL?.toLowerCase()) return json({error:'Conta não autorizada.'},403);
  const old=env.AVALON_LEGACY_OWNER, next=session.user.id;
  if(!old || old===next) return json({error:'Identidade de origem inválida.'},409);
  const previous=await db.prepare('SELECT * FROM avalon_identity_transitions WHERE legacy_id=?').bind(old).first();
  if(previous) return previous.user_id===next ? json({migrated:true,alreadyApplied:true,accountId:next}) : json({error:'Transição já concluída.'},409);
  // Preserve existing profile objects. Originals remain available for recovery.
  if(bucket) for(const slot of ['photo','cover']) {
    const source=`player-profiles/${digest(old).toString('hex')}/${slot}`;
    const target=`player-profiles/${digest(next).toString('hex')}/${slot}`;
    const object=await bucket.get(source);
    if(object) await bucket.put(target,object.body,{httpMetadata:object.httpMetadata});
  }
  const updates=[['stores','owner'],['store_members','user'],['tournaments','owner_id'],['registrations','user'],['loyalty_ledger','user'],['shop_wallets','user']];
  // D1 batch is atomic; the unique audit record prevents double claim and races.
  const results=await db.batch([
    db.prepare('INSERT INTO avalon_identity_transitions (legacy_id,user_id,created_at) VALUES (?,?,?)').bind(old,next,new Date().toISOString()),
    ...updates.map(([table,column])=>db.prepare(`UPDATE ${table} SET ${column}=? WHERE ${column}=?`).bind(next,old)),
  ]);
  return json({migrated:true,accountId:next,changed:updates.map(([table],i)=>({table,rows:results[i+1].meta?.changes||0}))});
}
