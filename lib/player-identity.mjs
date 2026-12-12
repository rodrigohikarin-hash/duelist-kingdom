import { createHash, randomBytes } from 'node:crypto';
const json = (value, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { status });
};
const hash = (token) => createHash('sha256').update(token).digest('hex');
export async function playerIdentity(db, req) {
  try {
    const user = req.headers.get('oai-authenticated-user-id');
    if (!user) fail('Entre com sua conta Avalon.', 401);
    const url = new URL(req.url),
      store = url.searchParams.get('store') || '';
    if (req.method === 'GET') {
      if (!store) {
        const links = await db
          .prepare(
            'SELECT p.store,p.ranking_id,s.data FROM avalon_player_links p JOIN stores s ON s.id=p.store WHERE p.user_id=? ORDER BY p.store',
          )
          .bind(user)
          .all();
        return json({
          accountId: user,
          links: links.results.map((r) => ({
            store: r.store,
            storeName: JSON.parse(r.data).name,
            rankingId: r.ranking_id,
          })),
        });
      }
      const role = await db
        .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
        .bind(store, user)
        .first();
      if (!role || !['owner', 'staff'].includes(role.role))
        fail('Somente a equipe desta loja pode gerenciar vínculos.', 403);
      const links = await db
        .prepare(
          'SELECT p.ranking_id,p.user_id,p.wallet_id,p.linked_at,u.name FROM avalon_player_links p JOIN avalon_user u ON u.id=p.user_id WHERE p.store=? ORDER BY p.ranking_id',
        )
        .bind(store)
        .all();
      const wallets = await db
        .prepare(
          "SELECT id,name FROM shop_wallets WHERE store=? AND unit='brl' AND user IS NULL ORDER BY name LIMIT 1000",
        )
        .bind(store)
        .all();
      const players = await db
        .prepare(
          "SELECT upper(trim(json_extract(p.value,'$.rankingId'))) AS rankingId,max(json_extract(p.value,'$.name')) AS name FROM tournaments t,json_each(t.data,'$.players') p WHERE t.owner_id=? AND json_extract(p.value,'$.rankingId') IS NOT NULL GROUP BY upper(trim(json_extract(p.value,'$.rankingId'))) LIMIT 2000",
        )
        .bind(store)
        .all();
      return json({
        store,
        links: links.results,
        wallets: wallets.results,
        players: players.results.filter(
          (p) => p.rankingId && !links.results.some((l) => l.ranking_id === p.rankingId),
        ),
      });
    }
    if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
    if (req.headers.get('origin') !== url.origin) fail('Origem inválida.', 403);
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 6000) fail('Dados grandes demais.', 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      fail('Dados inválidos.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body))
      fail('Dados inválidos.');
    if (body.action === 'invite') {
      if (Object.keys(body).some((k) => !['action', 'rankingId', 'walletId'].includes(k)))
        fail('Campos não permitidos.');
      const member = await db
        .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
        .bind(store, user)
        .first();
      if (!member || !['owner', 'staff'].includes(member.role))
        fail('Somente a equipe desta loja pode criar o vínculo.', 403);
      const rankingId =
        typeof body.rankingId === 'string' ? body.rankingId.trim().toUpperCase() : '';
      if (!/^[A-Z0-9_-]{1,40}$/.test(rankingId)) fail('Informe um ID válido do jogador.');
      if (
        await db
          .prepare(
            'SELECT user_id FROM avalon_player_links WHERE store=? AND ranking_id=?',
          )
          .bind(store, rankingId)
          .first()
      )
        fail(
          'Este jogador já está vinculado. O vínculo não pode ser transferido por edição.',
          409,
        );
      const walletId = body.walletId || null;
      if (walletId !== null && (typeof walletId !== 'string' || walletId.length > 80))
        fail('Carteira inválida.');
      const exists = await db
        .prepare(
          "SELECT 1 AS found FROM tournaments t,json_each(t.data,'$.players') p WHERE t.owner_id=? AND upper(trim(json_extract(p.value,'$.rankingId')))=? LIMIT 1",
        )
        .bind(store, rankingId)
        .first();
      if (!exists) fail('Este ID não está cadastrado nos torneios desta loja.', 404);
      if (
        walletId &&
        !(await db
          .prepare(
            "SELECT id FROM shop_wallets WHERE store=? AND id=? AND unit='brl' AND user IS NULL",
          )
          .bind(store, walletId)
          .first())
      )
        fail('Selecione uma carteira sem vínculo desta loja.', 409);
      const token = randomBytes(32).toString('base64url'),
        expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await db
        .prepare(
          'INSERT INTO avalon_player_invites(hash,store,ranking_id,wallet_id,created_by,expires_at) VALUES(?,?,?,?,?,?)',
        )
        .bind(hash(token), store, rankingId, walletId, user, expires)
        .run();
      return json({ code: token, expires, rankingId });
    }
    if (body.action === 'accept') {
      if (Object.keys(body).some((k) => !['action', 'code'].includes(k)))
        fail('Campos não permitidos.');
      if (typeof body.code !== 'string' || !/^[-_A-Za-z0-9]{43}$/.test(body.code))
        fail('Código de vínculo inválido.');
      const digest = hash(body.code),
        now = new Date().toISOString();
      const invite = await db
        .prepare('SELECT * FROM avalon_player_invites WHERE hash=? AND expires_at>?')
        .bind(digest, now)
        .first();
      if (!invite || (invite.used_by && invite.used_by !== user))
        fail('Código inválido, expirado ou já utilizado.', 409);
      // O batch consome o convite e vincula a carteira juntos. Não altera o saldo.
      await db.batch([
        db
          .prepare(
            `INSERT INTO avalon_player_links(store,ranking_id,user_id,wallet_id,linked_at)
      SELECT i.store,i.ranking_id,?,i.wallet_id,? FROM avalon_player_invites i WHERE i.hash=? AND i.expires_at>? AND (i.used_by IS NULL OR i.used_by=?)
      AND (i.wallet_id IS NULL OR EXISTS(SELECT 1 FROM shop_wallets w WHERE w.store=i.store AND w.id=i.wallet_id AND w.unit='brl' AND (w.user IS NULL OR w.user=?)))
      ON CONFLICT(store,ranking_id) DO NOTHING`,
          )
          .bind(user, now, digest, now, user, user),
        db
          .prepare(
            `UPDATE avalon_player_invites SET used_by=?,used_at=? WHERE hash=? AND expires_at>? AND (used_by IS NULL OR used_by=?) AND EXISTS(SELECT 1 FROM avalon_player_links p WHERE p.store=avalon_player_invites.store AND p.ranking_id=avalon_player_invites.ranking_id AND p.user_id=? AND p.wallet_id IS avalon_player_invites.wallet_id)`,
          )
          .bind(user, now, digest, now, user, user),
        db
          .prepare(
            `UPDATE shop_wallets SET user=? WHERE store=? AND id=? AND unit='brl' AND (user IS NULL OR user=?) AND EXISTS(SELECT 1 FROM avalon_player_invites i JOIN avalon_player_links p ON p.store=i.store AND p.ranking_id=i.ranking_id WHERE i.hash=? AND i.used_by=? AND p.user_id=? AND p.wallet_id=shop_wallets.id)`,
          )
          .bind(user, invite.store, invite.wallet_id, user, digest, user, user),
        db
          .prepare(
            `INSERT INTO store_members(store,user,role) SELECT store,?,'player' FROM avalon_player_invites WHERE hash=? AND used_by=? ON CONFLICT(store,user) DO NOTHING`,
          )
          .bind(user, digest, user),
      ]);
      const saved = await db
        .prepare('SELECT used_by FROM avalon_player_invites WHERE hash=?')
        .bind(digest)
        .first();
      if (saved?.used_by !== user)
        fail('O jogador ou a carteira já possui outro vínculo. Consulte a loja.', 409);
      return json({ ok: true, store: invite.store, rankingId: invite.ranking_id });
    }
    fail('Ação inválida.');
  } catch (error) {
    if (error.status) return json({ error: error.message }, error.status);
    if (/UNIQUE constraint/.test(error.message || ''))
      return json({ error: 'A conta ou carteira já possui um vínculo nesta loja.' }, 409);
    console.error('player-identity:', error.name);
    return json(
      { error: 'Não foi possível concluir o vínculo. Nenhum saldo foi alterado.' },
      500,
    );
  }
}
