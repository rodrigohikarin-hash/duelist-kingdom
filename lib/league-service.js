/*
 * API da comunidade: lojas, convites, inscrições, presença e fidelidade.
 * As ações POST são separadas por b.action; mantenha as verificações de papel
 * e os filtros por loja em qualquer nova consulta ou alteração.
 */
import { monthlyRanking, validateEvent } from './ranking.mjs';
import { GAMES, gameOf } from './swiss-core.mjs';
import { needsGameScore } from './game-rules.mjs';
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { status });
};
const text = (v, min = 1, max = 120) => {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max)
    fail('Texto inválido.');
  return v.trim();
};
const number = (v, max = 10000000) => {
  if (!Number.isSafeInteger(v) || v < 0 || v > max) fail('Valor inválido.');
  return v;
};
const sha = async (v) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
const now = () => new Date().toISOString();
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const roles = ['owner', 'staff', 'judge', 'player'];
export async function league(db, req) {
  try {
    const user = req.headers.get('oai-authenticated-user-id');
    if (!user) return json({ error: 'Entre com sua conta para acessar a liga.' }, 401);
    const url = new URL(req.url),
      store = url.searchParams.get('store') || '';
    if (req.method === 'GET') {
      if (!store) {
        const rows = await db
          .prepare(
            `SELECT s.id,s.data,m.role FROM stores s LEFT JOIN store_members m ON
m.store=s.id AND m.user=? WHERE m.user IS NOT NULL OR
json_extract(s.data,'$.published')=1 ORDER BY json_extract(s.data,'$.name')
LIMIT 200`,
          )
          .bind(user)
          .all();
        return json({
          stores: rows.results.map((r) => {
            const p = JSON.parse(r.data);
            return {
              id: r.id,
              name: p.name,
              address: p.address,
              description: p.description,
              brandColor: p.brandColor,
              published: p.published,
              role: r.role || null,
            };
          }),
          user,
        });
      }
      const s = await db.prepare('SELECT * FROM stores WHERE id=?').bind(store).first();
      if (!s) fail('Loja não encontrada.', 404);
      const profile = JSON.parse(s.data);
      const member = await db
        .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
        .bind(store, user)
        .first();
      if (!member && !profile.published) fail('Esta loja exige convite.', 403);
      const role = member?.role || 'visitor',
        admin = ['owner', 'staff', 'judge'].includes(role);
      const game = url.searchParams.get('game') || 'yugioh',
        month = url.searchParams.get('month') || now().slice(0, 7);
      if (!Object.hasOwn(GAMES, game) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
        fail('Mês ou jogo inválido.');
      const ev = await db
        .prepare(
          `SELECT data,revision FROM tournaments WHERE owner_id=? AND event_date BETWEEN ?
AND ? AND coalesce(json_extract(data,'$.game'),'yugioh')=? ORDER BY event_date
DESC,id DESC LIMIT 200`,
        )
        .bind(store, month + '-01', month + '-31', game)
        .all();
      const events = ev.results.map((r) => ({
        event: JSON.parse(r.data),
        revision: r.revision,
      }));
      const reg = await db
        .prepare(
          'SELECT * FROM registrations WHERE store=?' +
            (admin ? '' : ' AND user=?') +
            " AND event IN (SELECT id FROM tournaments WHERE owner_id=? AND event_date BETWEEN ? AND ? AND coalesce(json_extract(data,'$.game'),'yugioh')=?) ORDER BY created ASC LIMIT 10000",
        )
        .bind(
          ...(admin
            ? [store, store, month + '-01', month + '-31', game]
            : [store, user, store, month + '-01', month + '-31', game]),
        )
        .all();
      const finance = role === 'owner' || role === 'staff';
      const money = await db
        .prepare(
          'SELECT id,' +
            (finance
              ? 'data'
              : "json_object('feeCents',json_extract(data,'$.feeCents')) AS data") +
            " FROM store_records WHERE store=? AND kind='event-settings'",
        )
        .bind(store)
        .all();
      const points = await db
        .prepare(
          'SELECT coalesce(sum(points),0) AS balance FROM loyalty_ledger WHERE store=? AND user=?',
        )
        .bind(store, user)
        .first();
      const history = await db
        .prepare(
          `SELECT id,points,description,created FROM loyalty_ledger WHERE store=? AND
user=? ORDER BY created DESC LIMIT 100`,
        )
        .bind(store, user)
        .all();
      const claims = await db
        .prepare(
          "SELECT id,data FROM store_records WHERE store=? AND kind='redemption'" +
            (admin ? '' : " AND json_extract(data,'$.user')=?") +
            ' LIMIT 500',
        )
        .bind(...(admin ? [store] : [store, user]))
        .all();
      const reports = await db
        .prepare(
          "SELECT id,data FROM store_records WHERE store=? AND kind='report'" +
            (admin
              ? ''
              : " AND (json_extract(data,'$.aUser')=? OR json_extract(data,'$.bUser')=?)") +
            ' LIMIT 1000',
        )
        .bind(...(admin ? [store] : [store, user, user]))
        .all();
      const team =
        role === 'owner'
          ? await db
              .prepare('SELECT user,role FROM store_members WHERE store=?')
              .bind(store)
              .all()
          : { results: [] };
      const safeProfile = structuredClone(profile);
      if (finance) {
        const system = await db
          .prepare("SELECT balance FROM shop_wallets WHERE store=? AND id='system'")
          .bind(store)
          .first();
        if (system) safeProfile.subscription.eventCredits = system.balance;
      }
      if (!finance) delete safeProfile.subscription;
      if (role === 'judge') reg.results = reg.results.map((r) => ({ ...r, paid: 0 }));
      return json({
        user,
        store: { id: store, ...safeProfile, revision: s.revision },
        role,
        events,
        registrations: reg.results,
        settings: money.results.map((r) => ({ id: r.id, ...JSON.parse(r.data) })),
        balance: points.balance,
        ledger: history.results,
        redemptions: claims.results.map((r) => ({ id: r.id, ...JSON.parse(r.data) })),
        reports: reports.results.map((r) => ({ id: r.id, ...JSON.parse(r.data) })),
        team: team.results,
        ranking: monthlyRanking(
          events.map((r) => r.event),
          month,
          game,
        ),
      });
    }
    if (req.method !== 'POST') return json({ error: 'Método inválido.' }, 405);
    if (req.headers.get('origin') && req.headers.get('origin') !== url.origin)
      fail('Origem inválida.', 403);
    const raw = await req.text();
    if (raw.length > 30000) fail('Dados grandes demais.', 413);
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      fail('JSON inválido.');
    }
    if (b.action === 'create-store') {
      const count = await db
        .prepare('SELECT count(*) AS n FROM stores WHERE owner=?')
        .bind(user)
        .first();
      if (count.n >= 20) fail('Limite de 20 lojas por conta.');
      const id = crypto.randomUUID(),
        data = {
          name: text(b.name, 2, 80),
          address: '',
          description: '',
          brandColor: '#86601c',
          published: false,
          attendancePoints: 10,
          firstVisitBonus: 10,
          rewards: [],
          subscription: { monthlyCents: 0, eventCredits: 0 },
        };
      await db.batch([
        db
          .prepare('INSERT INTO stores(id,owner,data) VALUES(?,?,?)')
          .bind(id, user, JSON.stringify(data)),
        db
          .prepare('INSERT INTO store_members(store,user,role) VALUES(?,?,?)')
          .bind(id, user, 'owner'),
      ]);
      return json({ id });
    }
    // Convites alteram o acesso: confira validade e consumo antes de criar o vínculo.
    if (b.action === 'accept-invite') {
      const hash = await sha(text(b.token, 20, 160)),
        invite = await db
          .prepare(
            'SELECT * FROM store_invites WHERE hash=? AND used IS NULL AND expires>?',
          )
          .bind(hash, now())
          .first();
      if (!invite) fail('Convite inválido, utilizado ou expirado.', 404);
      if (
        await db
          .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
          .bind(invite.store, user)
          .first()
      )
        fail('Sua conta já pertence à loja.');
      const rows = await db.batch([
        db
          .prepare(
            'UPDATE store_invites SET used=? WHERE hash=? AND used IS NULL AND expires>?',
          )
          .bind(user, hash, now()),
        db
          .prepare(
            `INSERT OR IGNORE INTO store_members(store,user,role) SELECT store,?,role FROM
store_invites WHERE hash=? AND used=?`,
          )
          .bind(user, hash, user),
      ]);
      if (!rows[0].meta.changes) fail('Convite já utilizado.', 409);
      return json({ id: invite.store });
    }
    if (!store) fail('Escolha uma loja.');
    const sr = await db.prepare('SELECT * FROM stores WHERE id=?').bind(store).first();
    if (!sr) fail('Loja não encontrada.', 404);
    const profile = JSON.parse(sr.data);
    const m = await db
      .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
      .bind(store, user)
      .first();
    let role = m?.role;
    if (b.action === 'join') {
      if (!profile.published) fail('Esta loja exige convite.', 403);
      await db
        .prepare(
          "INSERT OR IGNORE INTO store_members(store,user,role) VALUES(?,?,'player')",
        )
        .bind(store, user)
        .run();
      return json({ ok: true });
    }
    if (!role) fail('Vincule sua conta à loja antes de continuar.', 403);
    const allow = (list) => {
      if (!list.includes(role)) fail('Seu perfil não tem permissão para esta ação.', 403);
    };
    const eventRow = async () => {
      const row = await db
        .prepare('SELECT data,revision FROM tournaments WHERE owner_id=? AND id=?')
        .bind(store, text(b.event, 1, 100))
        .first();
      if (!row) fail('Torneio não encontrado.', 404);
      return { ...row, event: JSON.parse(row.data) };
    };
    const putRecord = (kind, id, data) =>
      db
        .prepare(
          `INSERT INTO store_records(store,kind,id,data) VALUES(?,?,?,?) ON
CONFLICT(store,kind,id) DO UPDATE SET data=excluded.data`,
        )
        .bind(store, kind, id, JSON.stringify(data));
    if (b.action === 'save-store') {
      allow(['owner']);
      if (b.revision !== sr.revision)
        fail('A loja foi alterada em outra sessão. Atualize a página.', 409);
      const rewards = Array.isArray(b.rewards)
        ? b.rewards.map((r) => ({
            id: text(r.id, 1, 80),
            name: text(r.name, 1, 80),
            cost: number(r.cost, 100000),
          }))
        : [];
      if (
        rewards.length > 30 ||
        rewards.some((r) => r.cost < 1) ||
        new Set(rewards.map((r) => r.id)).size !== rewards.length
      )
        fail('Recompensas inválidas.');
      const data = {
        ...profile,
        name: text(b.name, 2, 80),
        address: text(b.address || '', 0, 180),
        description: text(b.description || '', 0, 500),
        brandColor: /^#[0-9a-f]{6}$/i.test(b.brandColor) ? b.brandColor : '#86601c',
        published: b.published === true,
        attendancePoints: number(b.attendancePoints, 1000),
        firstVisitBonus: number(b.firstVisitBonus, 1000),
        rewards,
        subscription: {
          monthlyCents: number(b.monthlyCents, 1000000),
          // O saldo antigo vira a abertura do extrato. Depois disso não pode
          // ser reescrito pelas configurações, pois perderia a rastreabilidade.
          eventCredits: profile.subscription?.eventCredits || 0,
        },
      };
      const initialized = await db
        .prepare("SELECT id FROM shop_wallets WHERE store=? AND id='system'")
        .bind(store)
        .first();
      if (!initialized) data.subscription.eventCredits = number(b.eventCredits, 100000);
      const r = await db
        .prepare(
          `UPDATE stores SET data=?,revision=revision+1 WHERE id=? AND revision=?
          AND (NOT EXISTS(SELECT 1 FROM shop_wallets WHERE store=? AND id='system')
          OR coalesce(json_extract(data,'$.subscription.eventCredits'),0)=?)`,
        )
        .bind(
          JSON.stringify(data),
          store,
          sr.revision,
          store,
          data.subscription.eventCredits,
        )
        .run();
      if (!r.meta.changes) fail('Conflito de versão.', 409);
      return json({ ok: true });
    }
    if (b.action === 'invite') {
      allow(['owner']);
      if (!['staff', 'judge', 'player'].includes(b.role)) fail('Perfil inválido.');
      const token = crypto.randomUUID() + crypto.randomUUID(),
        hash = await sha(token);
      await db
        .prepare('INSERT INTO store_invites(hash,store,role,expires) VALUES(?,?,?,?)')
        .bind(hash, store, b.role, new Date(Date.now() + 7 * 86400000).toISOString())
        .run();
      return json({ token, role: b.role, expiresInDays: 7 });
    }
    if (b.action === 'member-role') {
      allow(['owner']);
      if (!['staff', 'judge', 'player', 'remove'].includes(b.role) || b.user === user)
        fail('Não é possível alterar o proprietário.');
      if (b.role === 'remove')
        await db
          .prepare("DELETE FROM store_members WHERE store=? AND user=? AND role!='owner'")
          .bind(store, text(b.user))
          .run();
      else
        await db
          .prepare(
            "UPDATE store_members SET role=? WHERE store=? AND user=? AND role!='owner'",
          )
          .bind(b.role, store, text(b.user))
          .run();
      return json({ ok: true });
    }
    if (b.action === 'event-settings') {
      allow(['owner', 'staff']);
      await eventRow();
      const old = await db
        .prepare(
          "SELECT data FROM store_records WHERE store=? AND kind='event-settings' AND id=?",
        )
        .bind(store, b.event)
        .first();
      const settings = old ? JSON.parse(old.data) : {};
      await putRecord('event-settings', b.event, {
        ...settings,
        feeCents: number(b.feeCents),
        prizeCents: number(b.prizeCents),
        otherCents: number(b.otherCents),
        organizingMinutes: number(b.organizingMinutes, 100000),
      }).run();
      return json({ ok: true });
    }
    if (b.action === 'register') {
      const { event: e } = await eventRow();
      if (e.status !== 'open') fail('Inscrições encerradas.');
      const name = text(b.name, 1, 80),
        rankingId =
          'DK-' +
          user
            .replace(/[^A-Za-z0-9]/g, '')
            .toUpperCase()
            .slice(0, 32);
      if (!rankingId || rankingId === 'DK-') fail('Conta inválida.');
      const existing = await db
        .prepare('SELECT status FROM registrations WHERE store=? AND event=? AND user=?')
        .bind(store, e.id, user)
        .first();
      if (existing) fail('Você já possui inscrição. Consulte sua situação.');
      const result = await db
        .prepare(
          `INSERT INTO registrations(store,event,user,ranking_id,name,status,created)
SELECT ?,?,?,?,?,CASE WHEN (SELECT count(*) FROM registrations WHERE store=?
AND event=? AND status IN ('confirmed','checked')) + (SELECT count(*) FROM
json_each(t.data,'$.players') p WHERE NOT EXISTS(SELECT 1 FROM registrations r
WHERE r.store=? AND r.event=? AND r.status IN ('confirmed','checked') AND
r.ranking_id=json_extract(p.value,'$.rankingId'))) <
json_extract(t.data,'$.capacity') THEN 'confirmed' ELSE 'waitlisted' END,? FROM
tournaments t WHERE t.owner_id=? AND t.id=? AND t.status='open'`,
        )
        .bind(
          store,
          e.id,
          user,
          rankingId,
          name,
          store,
          e.id,
          store,
          e.id,
          now(),
          store,
          e.id,
        )
        .run();
      if (!result.meta.changes) fail('Inscrições encerradas.', 409);
      return json({ ok: true });
    }
    if (b.action === 'cancel-registration') {
      const { event: e } = await eventRow();
      if (e.status !== 'open') fail('Procure o organizador para cancelar após o início.');
      const r = await db
        .prepare(
          `SELECT * FROM registrations WHERE store=? AND event=? AND user=? AND status IN
('confirmed','waitlisted')`,
        )
        .bind(store, e.id, user)
        .first();
      if (!r) fail('Inscrição não pode ser cancelada.');
      if (e.players.some((p) => p.rankingId === r.ranking_id))
        fail('A inscrição já foi importada. Procure o organizador.');
      await db
        .prepare(
          `UPDATE registrations SET status='cancelled' WHERE store=? AND event=? AND
user=? AND status IN ('confirmed','waitlisted')`,
        )
        .bind(store, e.id, user)
        .run();
      return json({ ok: true });
    }
    if (b.action === 'promote') {
      allow(['owner', 'staff']);
      const { event: e } = await eventRow();
      if (e.status !== 'open') fail('O torneio já começou.');
      const r = await db
        .prepare(
          `UPDATE registrations SET status='confirmed' WHERE store=? AND event=? AND
user=? AND status='waitlisted' AND (SELECT count(*) FROM registrations WHERE
store=? AND event=? AND status IN ('confirmed','checked')) + ? < ? AND
user=(SELECT user FROM registrations WHERE store=? AND event=? AND
status='waitlisted' ORDER BY created,user LIMIT 1)`,
        )
        .bind(
          store,
          e.id,
          text(b.user),
          store,
          e.id,
          e.players.filter((p) => !String(p.rankingId || '').startsWith('DK-')).length,
          e.capacity,
          store,
          e.id,
        )
        .run();
      if (!r.meta.changes) fail('Sem vaga ou não é a primeira inscrição da fila.', 409);
      return json({ ok: true });
    }
    // Transfere inscritos confirmados para a lista usada nos pareamentos.
    if (b.action === 'import-registrations') {
      allow(['owner', 'staff']);
      const row = await eventRow(),
        e = row.event;
      if (e.status !== 'open') fail('Importe antes de iniciar o torneio.');
      const regs = await db
        .prepare(
          `SELECT ranking_id,name FROM registrations WHERE store=? AND event=? AND status
IN ('confirmed','checked') ORDER BY created`,
        )
        .bind(store, e.id)
        .all();
      for (const r of regs.results)
        if (!e.players.some((p) => p.rankingId === r.ranking_id))
          e.players.push({
            id: crypto.randomUUID(),
            rankingId: r.ranking_id,
            name: r.name,
          });
      validateEvent(e);
      const r = await db
        .prepare(
          `UPDATE tournaments SET data=?,revision=revision+1,updated_at=? WHERE owner_id=?
AND id=? AND revision=?`,
        )
        .bind(JSON.stringify(e), now(), store, e.id, row.revision)
        .run();
      if (!r.meta.changes) fail('Torneio mudou. Atualize antes de importar.', 409);
      return json({ ok: true });
    }
    if (b.action === 'checkin-code') {
      allow(['owner', 'staff']);
      const { event: e } = await eventRow();
      if (e.status === 'done') fail('Evento encerrado.');
      const code = crypto.randomUUID();
      await putRecord('checkin', e.id, { code, expires: Date.now() + 2 * 3600000 }).run();
      return json({ code, expiresInMinutes: 120 });
    }
    // Presença e pontos de fidelidade devem continuar protegidos contra repetição.
    if (b.action === 'checkin') {
      const { event: e } = await eventRow();
      if (e.status === 'done') fail('Evento encerrado.');
      const target = ['owner', 'staff'].includes(role) && b.user ? text(b.user) : user;
      if (target === user && !['owner', 'staff'].includes(role)) {
        const saved = await db
          .prepare(
            "SELECT data FROM store_records WHERE store=? AND kind='checkin' AND id=?",
          )
          .bind(store, e.id)
          .first();
        const c = saved && JSON.parse(saved.data);
        if (!c || c.code !== b.code || c.expires < Date.now())
          fail('Código de presença inválido ou expirado.', 403);
      }
      const r = await db
        .prepare(
          `SELECT * FROM registrations WHERE store=? AND event=? AND user=? AND status IN
('confirmed','checked')`,
        )
        .bind(store, e.id, target)
        .first();
      if (!r) fail('É necessário ter inscrição confirmada.');
      const dt = now();
      await db.batch([
        db
          .prepare(
            `UPDATE registrations SET checked=coalesce(checked,?),status='checked' WHERE
store=? AND event=? AND user=? AND status IN ('confirmed','checked')`,
          )
          .bind(dt, store, e.id, target),
        db
          .prepare(
            'INSERT OR IGNORE INTO loyalty_ledger(store,user,id,points,description,created) VALUES(?,?,?,?,?,?)',
          )
          .bind(
            store,
            target,
            'attendance:' + e.id,
            profile.attendancePoints,
            'Presença: ' + e.name,
            dt,
          ),
        db
          .prepare(
            'INSERT OR IGNORE INTO loyalty_ledger(store,user,id,points,description,created) VALUES(?,?,?,?,?,?)',
          )
          .bind(
            store,
            target,
            'first-visit',
            profile.firstVisitBonus,
            'Primeira participação na loja',
            dt,
          ),
      ]);
      return json({ ok: true });
    }
    if (b.action === 'payment') {
      allow(['owner', 'staff']);
      const { event: e } = await eventRow();
      const r = await db
        .prepare('UPDATE registrations SET paid=? WHERE store=? AND event=? AND user=?')
        .bind(number(b.paidCents), store, e.id, text(b.user))
        .run();
      if (!r.meta.changes) fail('Inscrição não encontrada.');
      return json({ ok: true });
    }
    // requestId identifica a tentativa de resgate. Repetir a mesma solicitação
    // não deve descontar os pontos novamente. O débito depende do saldo no banco.
    if (b.action === 'redeem') {
      const id = text(b.requestId, 10, 100);
      const existing = await db
        .prepare(
          "SELECT id FROM store_records WHERE store=? AND kind='redemption' AND id=?",
        )
        .bind(store, user + ':' + id)
        .first();
      if (existing) return json({ ok: true });
      const reward = profile.rewards.find((r) => r.id === b.reward);
      if (!reward) fail('Recompensa indisponível.');
      const dt = now(),
        claim = {
          user,
          reward: reward.name,
          cost: reward.cost,
          status: 'pending',
          created: dt,
        };
      const r = await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO loyalty_ledger(store,user,id,points,description,created)
SELECT ?,?,?,?,?,? WHERE (SELECT coalesce(sum(points),0) FROM loyalty_ledger
WHERE store=? AND user=?)>=?`,
          )
          .bind(
            store,
            user,
            'redeem:' + id,
            -reward.cost,
            'Resgate: ' + reward.name,
            dt,
            store,
            user,
            reward.cost,
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO store_records(store,kind,id,data) SELECT
?,'redemption',?,? WHERE EXISTS(SELECT 1 FROM loyalty_ledger WHERE store=? AND
user=? AND id=?)`,
          )
          .bind(
            store,
            user + ':' + id,
            JSON.stringify(claim),
            store,
            user,
            'redeem:' + id,
          ),
      ]);
      if (
        !r[1].meta.changes &&
        !(await db
          .prepare(
            "SELECT id FROM store_records WHERE store=? AND kind='redemption' AND id=?",
          )
          .bind(store, user + ':' + id)
          .first())
      )
        fail('Saldo insuficiente.');
      return json({ ok: true });
    }
    if (b.action === 'fulfill') {
      allow(['owner', 'staff']);
      const r = await db
        .prepare(
          `UPDATE store_records SET
data=json_set(data,'$.status','delivered','$.deliveredAt',?) WHERE store=? AND
kind='redemption' AND id=? AND json_extract(data,'$.status')='pending'`,
        )
        .bind(now(), store, text(b.id, 1, 200))
        .run();
      if (!r.meta.changes) fail('Resgate já concluído ou cancelado.', 409);
      return json({ ok: true });
    }
    if (b.action === 'refund-redemption') {
      allow(['owner', 'staff']);
      const id = text(b.id, 1, 200),
        row = await db
          .prepare(
            "SELECT data FROM store_records WHERE store=? AND kind='redemption' AND id=?",
          )
          .bind(store, id)
          .first();
      if (!row) fail('Resgate não encontrado.');
      const claim = JSON.parse(row.data);
      if (claim.status === 'delivered') fail('O resgate já foi entregue.', 409);
      await db.batch([
        db
          .prepare(
            `UPDATE store_records SET data=json_set(data,'$.status','cancelled') WHERE
store=? AND kind='redemption' AND id=? AND
json_extract(data,'$.status')='pending'`,
          )
          .bind(store, id),
        db
          .prepare(
            `INSERT OR IGNORE INTO loyalty_ledger(store,user,id,points,description,created)
SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM store_records WHERE store=? AND
kind='redemption' AND id=? AND json_extract(data,'$.status')='cancelled')`,
          )
          .bind(
            store,
            claim.user,
            'refund:' + id,
            claim.cost,
            'Estorno de pontos: ' + claim.reward,
            now(),
            store,
            id,
          ),
      ]);
      return json({ ok: true });
    }
    // O envio do jogador passa por confirmação; divergências exigem revisão.
    if (b.action === 'report-result') {
      const row = await eventRow(),
        e = row.event;
      if (e.status !== 'live') fail('O torneio precisa estar em andamento.');
      const match = e.matches.find((m) => m.round === b.round && m.table === b.table);
      if (!match || match.result || match.b === null)
        fail('Mesa não disponível para envio.');
      if (
        !['a', 'b', 'draw'].includes(b.result) ||
        (b.result === 'draw' && (gameOf(e) === 'yugioh' || match.phase === 'cut'))
      )
        fail('Resultado inválido.');
      const ids = [match.a, match.b].map(
        (id) => e.players.find((p) => p.id === id)?.rankingId,
      );
      const regs = await db
        .prepare('SELECT user,ranking_id FROM registrations WHERE store=? AND event=?')
        .bind(store, e.id)
        .all();
      const [aUser, bUser] = ids.map(
        (id) => regs.results.find((r) => r.ranking_id === id)?.user,
      );
      if (!aUser || !bUser || ![aUser, bUser].includes(user))
        fail(
          'Somente os jogadores vinculados a esta mesa podem informar o resultado.',
          403,
        );
      let vote = b.result;
      if (needsGameScore(e)) {
        const score = {
          result: b.result,
          gamesA: b.gamesA,
          gamesB: b.gamesB,
          gameDraws: b.gameDraws,
        };
        const candidate = structuredClone(e);
        Object.assign(
          candidate.matches.find((m) => m.round === b.round && m.table === b.table),
          score,
        );
        try {
          validateEvent(candidate);
        } catch (error) {
          fail(error.message);
        }
        vote = JSON.stringify(score);
      }
      const id = e.id + ':' + b.round + ':' + b.table;
      const old = await db
        .prepare(
          "SELECT data FROM store_records WHERE store=? AND kind='report' AND id=?",
        )
        .bind(store, id)
        .first();
      let data = old
        ? JSON.parse(old.data)
        : {
            event: e.id,
            round: b.round,
            table: b.table,
            aUser,
            bUser,
            aName: e.players.find((p) => p.id === match.a)?.name,
            bName: e.players.find((p) => p.id === match.b)?.name,
            votes: {},
            status: 'pending',
          };
      if (data.status === 'conflict' || data.status === 'applied')
        fail('Mesa já encaminhada. Procure o juiz.');
      // JSON path is selected from fixed strings; no user-controlled SQL interpolation.
      const path = user === aUser ? '$.votes.a' : '$.votes.b';
      await db
        .prepare(
          "INSERT OR IGNORE INTO store_records(store,kind,id,data) VALUES(?,'report',?,?)",
        )
        .bind(store, id, JSON.stringify(data))
        .run();
      const previousVote = user === aUser ? data.votes.a : data.votes.b;
      if (previousVote && previousVote !== vote)
        fail('Seu resultado já foi enviado. Procure a arbitragem para corrigir.');
      await db
        .prepare(
          `UPDATE store_records SET data=json_set(data,?,?) WHERE store=? AND
kind='report' AND id=? AND json_extract(data,'$.status')='pending' AND
json_extract(data,?) IS NULL`,
        )
        .bind(path, vote, store, id, path)
        .run();
      data = JSON.parse(
        (
          await db
            .prepare(
              "SELECT data FROM store_records WHERE store=? AND kind='report' AND id=?",
            )
            .bind(store, id)
            .first()
        ).data,
      );
      if (data.votes.a && data.votes.b) {
        if (data.votes.a !== data.votes.b) {
          await db
            .prepare(
              `UPDATE store_records SET data=json_set(data,'$.status','conflict') WHERE
store=? AND kind='report' AND id=?`,
            )
            .bind(store, id)
            .run();
          return json({ ok: true, message: 'Divergência enviada à arbitragem.' });
        }
        if (needsGameScore(e)) Object.assign(match, JSON.parse(data.votes.a));
        else match.result = data.votes.a;
        for (const key of ['tieOrder', 'tieDecisions', 'tieApprovedAt']) delete e[key];
        validateEvent(e);
        const update = await db
          .prepare(
            `UPDATE tournaments SET data=?,revision=revision+1,updated_at=? WHERE owner_id=?
AND id=? AND revision=?`,
          )
          .bind(JSON.stringify(e), now(), store, e.id, row.revision)
          .run();
        if (!update.meta.changes)
          fail('A mesa mudou. Atualize e procure a arbitragem.', 409);
        await db
          .prepare(
            `UPDATE store_records SET data=json_set(data,'$.status','applied') WHERE store=?
AND kind='report' AND id=?`,
          )
          .bind(store, id)
          .run();
      }
      return json({
        ok: true,
        message:
          data.votes.a && data.votes.b
            ? 'Resultado confirmado pelos dois jogadores.'
            : 'Aguardando confirmação do adversário.',
      });
    }
    // Decisão da organização sobre um resultado pendente ou em conflito.
    if (b.action === 'resolve-report') {
      allow(['owner', 'staff', 'judge']);
      const row = await eventRow(),
        e = row.event;
      const match = e.matches.find((m) => m.round === b.round && m.table === b.table);
      if (!match) fail('Mesa não encontrada.');
      if (e.cutSeeds && match.phase !== 'cut')
        fail('Reabra a classificação e remova o corte antes de corrigir o suíço.');
      match.result = b.result;
      if (needsGameScore(e))
        Object.assign(match, {
          gamesA: b.gamesA,
          gamesB: b.gamesB,
          gameDraws: b.gameDraws,
        });
      for (const key of ['tieOrder', 'tieDecisions', 'tieApprovedAt']) delete e[key];
      try {
        validateEvent(e);
      } catch (error) {
        fail(error.message);
      }
      const id = e.id + ':' + b.round + ':' + b.table;
      const r = await db
        .prepare(
          `UPDATE tournaments SET data=?,revision=revision+1,updated_at=? WHERE owner_id=?
AND id=? AND revision=?`,
        )
        .bind(JSON.stringify(e), now(), store, e.id, row.revision)
        .run();
      if (!r.meta.changes) fail('A mesa mudou. Atualize.', 409);
      await db
        .prepare(
          `UPDATE store_records SET data=json_set(data,'$.status','applied') WHERE store=?
AND kind='report' AND id=?`,
        )
        .bind(store, id)
        .run();
      return json({ ok: true });
    }
    fail('Ação desconhecida.');
  } catch (e) {
    return json(
      {
        error: e.status
          ? e.message
          : 'Não foi possível concluir. Atualize os dados e tente novamente.',
      },
      e.status || 500,
    );
  }
}
