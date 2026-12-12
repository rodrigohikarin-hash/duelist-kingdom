import { monthlyRanking } from './ranking.mjs';
import { GAMES } from './swiss-core.mjs';
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export async function playerDashboard(db, req) {
  const user = req.headers.get('oai-authenticated-user-id');
  if (!user)
    return json(
      { error: 'Entre com sua conta para consultar seus créditos e rankings.' },
      401,
    );
  const url = new URL(req.url),
    month = url.searchParams.get('month') || '',
    game = url.searchParams.get('game') || 'yugioh';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Object.hasOwn(GAMES, game))
    return json({ error: 'Mês ou jogo inválido.' }, 400);
  try {
    // Identidade exclusivamente da hospedagem; IDs digitados não concedem acesso a saldos.
    const rows = await db
      .prepare(
        `SELECT s.id,s.data,w.balance,w.updated,
      (SELECT coalesce(sum(l.points),0) FROM loyalty_ledger l WHERE l.store=s.id AND l.user=?) AS loyalty
      FROM stores s LEFT JOIN shop_wallets w ON w.store=s.id AND w.user=? AND w.unit='brl'
      WHERE json_extract(s.data,'$.published')=1 AND
      (w.user IS NOT NULL OR EXISTS(SELECT 1 FROM store_members m WHERE m.store=s.id AND m.user=?)
       OR EXISTS(SELECT 1 FROM registrations r WHERE r.store=s.id AND r.user=?))
      ORDER BY json_extract(s.data,'$.name') LIMIT 501`,
      )
      .bind(user, user, user, user)
      .all();
    if (rows.results.length > 500)
      return json(
        { error: 'Muitas lojas vinculadas. Entre em contato com o suporte.' },
        413,
      );
    const canonical =
      'DK-' +
      user
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 32);
    const stores = [];
    for (const s of rows.results) {
      const [events, ids] = await Promise.all([
        db
          .prepare(
            `SELECT data FROM tournaments WHERE owner_id=? AND status='done' AND event_date BETWEEN ? AND ? AND coalesce(json_extract(data,'$.game'),'yugioh')=? ORDER BY event_date,id LIMIT 1001`,
          )
          .bind(s.id, month + '-01', month + '-31', game)
          .all(),
        db
          .prepare(
            'SELECT ranking_id FROM registrations WHERE store=? AND user=? UNION SELECT ranking_id FROM avalon_player_links WHERE store=? AND user_id=?',
          )
          .bind(s.id, user, s.id, user)
          .all(),
      ]);
      if (events.results.length > 1000)
        return json({ error: 'Muitos torneios no período. Consulte a loja.' }, 413);
      const linked = new Set([
        canonical,
        ...ids.results.map((r) => r.ranking_id.trim().toUpperCase()),
      ]);
      const ranking = monthlyRanking(
        events.results.map((e) => JSON.parse(e.data)),
        month,
        game,
      ).standings.filter((p) => linked.has(p.rankingId));
      stores.push({
        id: s.id,
        name: JSON.parse(s.data).name,
        creditCents: s.balance ?? null,
        creditUpdated: s.updated ?? null,
        loyalty: s.loyalty,
        ranking,
      });
    }
    return json({ accountId: user, month, game, stores });
  } catch (e) {
    console.error('player-dashboard:', e);
    return json(
      { error: 'Não foi possível carregar sua área. Tente atualizar os dados.' },
      500,
    );
  }
}
