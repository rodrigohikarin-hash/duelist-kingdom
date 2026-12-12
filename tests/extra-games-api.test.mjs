import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, sqlite, store } from './retail.test.mjs';
import { saveEvent } from '../lib/events-service.js';
import { league } from '../lib/league-service.js';
import { getMatchHistory } from '../lib/match-history-service.js';
const request = (path, user, body, method = 'POST') =>
  new Request('https://test.local' + path + '?store=' + store, {
    method,
    headers: {
      'oai-authenticated-user-id': user,
      'X-Kingdom-Store': store,
      Origin: 'https://test.local',
      'Content-Type': 'application/json',
    },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
  });
test('Magic/Riftbound API: dupla confirmação exige o mesmo placar; juiz corrige jogos sem mudar pareamentos', async () => {
  for (const game of ['magic', 'riftbound']) {
    const e = {
      id: 'score-' + game,
      name: 'Copa ' + game,
      game,
      format: game === 'magic' ? 'Standard' : 'Standard Constructed',
      date: '2026-12-10',
      time: '14:00',
      location: 'QA',
      capacity: 8,
      rounds: 1,
      roundMinutes: 50,
      rulesReference: 'Regulamento de teste individual',
      percentageModel: 'wins',
      status: 'live',
      players: Array.from({ length: 8 }, (_, i) => ({
        id: 'p' + i,
        name: 'Pessoa ' + i,
        rankingId: 'SCORE-' + i,
      })),
      matches: Array.from({ length: 4 }, (_, i) => ({
        round: 1,
        table: i + 1,
        a: 'p' + i * 2,
        b: 'p' + (i * 2 + 1),
        result: '',
      })),
    };
    const put = async (event, revision, user = 'owner-account') =>
      saveEvent(db, request('/api/events', user, { event, revision }, 'PUT'));
    assert.equal((await put(e, 0)).status, 200);
    assert.equal((await put({...e,rulesReference:'Outro regulamento anunciado'},1)).status,400);
    for (const [i, user] of ['score-user-a', 'score-user-b'].entries()) {
      sqlite
        .prepare('INSERT OR IGNORE INTO store_members(store,user,role) VALUES(?,?,?)')
        .run(store, user, 'player');
      sqlite
        .prepare(
          'INSERT INTO registrations(store,event,user,ranking_id,name,status,created,paid) VALUES(?,?,?,?,?,?,?,?)',
        )
        .run(
          store,
          e.id,
          user,
          'SCORE-' + i,
          'Pessoa ' + i,
          'confirmed',
          '2026-12-10',
          0,
        );
    }
    const report = (user, fields) =>
      league(
        db,
        request('/api/league', user, {
          action: 'report-result',
          event: e.id,
          round: 1,
          table: 1,
          result: 'a',
          ...fields,
        }),
      );
    assert.equal(
      (await report('score-user-a', { gamesA: 0, gamesB: 2, gameDraws: 0 })).status,
      400,
    );
    assert.equal(
      (await report('score-user-a', { gamesA: 2, gamesB: 0, gameDraws: 0 })).status,
      200,
    );
    assert.equal(
      (
        await report('score-user-b', {
          gamesA: 2,
          gamesB: game === 'magic' ? 1 : 0,
          gameDraws: 0,
        })
      ).status,
      200,
    );
    let saved = JSON.parse(
      sqlite
        .prepare('SELECT data FROM tournaments WHERE owner_id=? AND id=?')
        .get(store, e.id).data,
    );
    assert.equal(saved.matches[0].result, game === 'magic' ? '' : 'a');
    const conflict = JSON.parse(
      sqlite
        .prepare(
          "SELECT data FROM store_records WHERE store=? AND kind='report' AND id=?",
        )
        .get(store, e.id + ':1:1').data,
    );
    assert.equal(conflict.status, game === 'magic' ? 'conflict' : 'applied');
    assert.equal(
      (
        await league(
          db,
          request('/api/league', 'judge-user', {
            action: 'resolve-report',
            event: e.id,
            round: 1,
            table: 1,
            result: 'a',
            gamesA: 2,
            gamesB: 0,
            gameDraws: 0,
          }),
        )
      ).status,
      200,
    );
    let row = sqlite
      .prepare('SELECT data,revision FROM tournaments WHERE owner_id=? AND id=?')
      .get(store, e.id);
    saved = JSON.parse(row.data);
    assert.equal(saved.matches[0].gamesA, 2);
    saved.matches[0].gamesB = 1;
    assert.equal((await put(saved, row.revision, 'judge-user')).status, 200);
    row = sqlite
      .prepare('SELECT data,revision FROM tournaments WHERE owner_id=? AND id=?')
      .get(store, e.id);
    saved = JSON.parse(row.data);
    saved.matches[0].table = 99;
    assert.equal((await put(saved, row.revision, 'judge-user')).status, 403);
    const response = await getMatchHistory(
      db,
      new Request(
        `https://test.local/api/match-history?store=${store}&game=${game}&player=SCORE-0`,
        { headers: { 'oai-authenticated-user-id': 'owner-account' } },
      ),
    );
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.summary.wins, 1);
    assert.equal(data.matches[0].gamesFor, 2);
  }
});
