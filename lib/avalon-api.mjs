import { authenticatedRequest, handleAvalonAuth } from './avalon-auth.mjs';
import { league } from './league-service.js';
import { shop } from './shop-service.js';
import { getEvents, saveEvent } from './events-service.js';
import { getRanking } from './ranking-service.js';
import { getMatchHistory } from './match-history-service.js';
import { calendar } from './calendar-service.js';
import { playerDashboard } from './player-dashboard.js';
import { playerIdentity } from './player-identity.mjs';
import { playerProfileMedia } from './player-profile-media.mjs';
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
async function ownRankingIds(db, user, store) {
  const links = await db
    .prepare(
      'SELECT ranking_id FROM avalon_player_links WHERE store=? AND user_id=? UNION SELECT ranking_id FROM registrations WHERE store=? AND user=?',
    )
    .bind(store, user, store, user)
    .all();
  return new Set([
    'DK-' +
      user
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 32),
    ...links.results.map((r) => r.ranking_id.trim().toUpperCase()),
  ]);
}
async function personalLeague(db, req, response, user) {
  if (!response.ok || req.method !== 'GET' || !new URL(req.url).searchParams.get('store'))
    return response;
  const data = await response.json();
  if (['owner', 'staff', 'judge'].includes(data.role)) return json(data);
  const ids = await ownRankingIds(db, user.id, data.store.id);
  data.events = data.events.map((row) => {
    const e = row.event,
      players = e.players.filter((p) =>
        ids.has((p.rankingId || '').trim().toUpperCase()),
      ),
      localIds = new Set(players.map((p) => p.id));
    const safe = Object.fromEntries(
      [
        'id',
        'name',
        'date',
        'time',
        'location',
        'game',
        'format',
        'status',
        'capacity',
        'rounds',
        'roundMinutes',
        'structure',
        'rulesReference',
      ]
        .filter((k) => e[k] !== undefined)
        .map((k) => [k, e[k]]),
    );
    return {
      revision: row.revision,
      event: {
        ...safe,
        participantCount: e.players.length,
        players,
        matches: e.matches.filter((m) => localIds.has(m.a) || localIds.has(m.b)),
      },
    };
  });
  data.ranking.standings = data.ranking.standings.filter((p) => ids.has(p.rankingId));
  data.reports = data.reports.map((r) => ({
    id: r.id,
    status: r.status,
    event: r.event,
    round: r.round,
    table: r.table,
  }));
  return json(data);
}
export async function avalonApi({ db, auth, bucket }, original) {
  try {
    const path = new URL(original.url).pathname;
    if (path.startsWith('/api/avalon-auth/'))
      return await handleAvalonAuth(auth, original);
    const identity = await authenticatedRequest(auth, original, {
      optional: path === '/api/calendar' && original.method === 'GET',
    });
    if (identity.response) return identity.response;
    const req = identity.request,
      user = identity.user;
    if (path === '/api/avalon-me') {
      if (req.method !== 'GET') return json({ error: 'Método não permitido.' }, 405);
      const methods = await db
        .prepare('SELECT providerId FROM avalon_account WHERE userId=?')
        .bind(user.id)
        .all();
      const stores = await db
        .prepare(
          'SELECT s.id,s.data,m.role FROM stores s JOIN store_members m ON m.store=s.id WHERE m.user=? ORDER BY s.id',
        )
        .bind(user.id)
        .all();
      return json({
        authMethods: {
          password: methods.results.some((a) => a.providerId === 'credential'),
          google: methods.results.some((a) => a.providerId === 'google'),
        },
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
        },
        stores: stores.results.map((s) => ({
          id: s.id,
          name: JSON.parse(s.data).name,
          role: s.role,
        })),
      });
    }
    if (path === '/api/player-identity') return await playerIdentity(db, req);
    if (path === '/api/player-dashboard') {
      if (req.method !== 'GET') return json({ error: 'Método não permitido.' }, 405);
      return await playerDashboard(db, req);
    }
    if (path === '/api/calendar') return await calendar(db, req);
    if (path === '/api/league')
      return await personalLeague(db, req, await league(db, req), user);
    if (path === '/api/shop') return await shop(db, req);
    if (path === '/api/events') {
      if (req.method === 'GET') return await getEvents(db, req);
      if (req.method === 'PUT') return await saveEvent(db, req);
      return json({ error: 'Método não permitido.' }, 405);
    }
    if (path === '/api/ranking' && req.method === 'GET') return await getRanking(db, req);
    if (path === '/api/match-history' && req.method === 'GET')
      return await getMatchHistory(db, req);
    if (
      path === '/api/player-profile' ||
      /^\/api\/player-profile\/(photo|cover)$/.test(path)
    )
      return await playerProfileMedia(bucket, req, path.split('/')[3]);
    return json({ error: 'Rota não disponível na conta Avalon.' }, 404);
  } catch (error) {
    console.error('avalon-api:', error.name);
    return json(
      { error: 'Não foi possível concluir a solicitação. Tente novamente.' },
      500,
    );
  }
}
