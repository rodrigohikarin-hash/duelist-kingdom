import {accountStorage as localStorage} from './account-storage.js';
import { escapeOptionalHtml as esc } from './ui/dom.js';
import { GAMES } from './swiss-core.mjs';
const root = document.querySelector('[data-match-history]');
if (root) {
  const $ = (s) => root.querySelector(s);
  let game = 'yugioh',
    player = '',
    opponent = '',
    page = 1,
    generation = 0,
    last = null,
    journey = '';
  try {
    game = localStorage.getItem('duel-arena-game') || game;
    journey = localStorage.getItem('kingdom-player-id') || '';
  } catch {}
  const requestedGame = new URLSearchParams(location.search).get('game');
  if (Object.hasOwn(GAMES, requestedGame)) game = requestedGame;
  if (!Object.hasOwn(GAMES, game)) game = 'yugioh';
  const label = (p) => `${p.name} · ${p.rankingId || 'sem ID — ' + p.eventName}`;
  function render(data) {
    last = data;
    player = data.player?.id || '';
    opponent = data.opponent?.id || '';
    page = data.page;
    $('[data-history-player]').innerHTML =
      '<option value="">Escolha um jogador</option>' +
      data.players
        .map((p) => `<option value="${esc(p.id)}">${esc(label(p))}</option>`)
        .join('');
    $('[data-history-player]').value = player;
    const stats = new Map(data.opponents.map((p) => [p.id, p]));
    $('[data-history-opponent]').innerHTML =
      '<option value="">Todos os adversários</option>' +
      data.players
        .filter((p) => p.id !== player)
        .map(
          (p) =>
            `<option value="${esc(p.id)}">${esc(label(p))} · ${stats.get(p.id)?.total || 0} confronto(s)</option>`,
        )
        .join('');
    $('[data-history-opponent]').value = opponent;
    $('[data-history-opponent]').disabled = !player;
    const s = data.summary;
    $('[data-history-summary]').innerHTML = player
      ? `<div class="history-stats"><div><span>Confrontos</span><strong>${s.total}</strong></div><div><span>Vitórias de ${esc(data.player.name)}</span><strong>${s.wins}</strong></div><div><span>${opponent ? 'Vitórias de ' + esc(data.opponent.name) : 'Vitórias dos adversários'}</span><strong>${s.losses}</strong></div><div><span>Empates</span><strong>${s.draws}</strong></div></div><p class="history-leader">${!s.total ? 'Nenhum confronto com resultado registrado.' : !opponent ? 'Escolha um adversário para comparar quem venceu mais.' : s.leader === 'tied' ? 'Mesmo número de vitórias dos dois lados.' : `${esc(s.leader === 'player' ? data.player.name : data.opponent.name)} venceu mais vezes.`}</p>${s.doubleLosses ? `<p>${s.doubleLosses} confronto(s) com derrota dupla, sem vitória para nenhum dos dois.</p>` : ''}`
      : '<p>Escolha um jogador para consultar seu histórico.</p>';
    $('[data-history-opponents]').innerHTML =
      player && data.opponents.length
        ? `<h3>Confrontos por adversário</h3><div class="ranking-scroll"><table><thead><tr><th>Adversário</th><th>Confrontos</th><th>Vitórias de ${esc(data.player.name)}</th><th>Vitórias do adversário</th><th>Empates</th><th>Derrotas duplas</th></tr></thead><tbody>${data.opponents.map((p) => `<tr><td><button type="button" data-compare="${esc(p.id)}">${esc(label(p))}</button></td><td>${p.total}</td><td>${p.wins}</td><td>${p.losses}</td><td>${p.draws}</td><td>${p.doubleLosses}</td></tr>`).join('')}</tbody></table></div>`
        : '';
    $('[data-history-matches]').innerHTML = data.matches.length
      ? `<h3>Partidas registradas</h3><div class="ranking-scroll"><table><thead><tr><th>Data e torneio</th><th>Rodada</th><th>Adversário</th><th>Resultado</th><th>Placar de jogos</th></tr></thead><tbody>${data.matches.map((m) => `<tr><td>${esc(m.date.split('-').reverse().join('/'))}<br>${esc(m.eventName)}</td><td>${m.phase === 'cut' ? 'Top Cut · ' : ''}${m.round} · Mesa ${m.table}</td><td>${esc(label(m.opponent))}</td><td>${esc(m.outcome === 'win' ? data.player.name + ' venceu' : m.outcome === 'loss' ? m.opponent.name + ' venceu' : m.outcome === 'draw' ? 'Empate' : 'Derrota dupla')}</td><td>${m.gamesFor !== null && m.gamesAgainst !== null ? m.gamesFor + '–' + m.gamesAgainst + (m.gameDraws ? ' · ' + m.gameDraws + ' empate(s)' : '') : '—'}</td></tr>`).join('')}</tbody></table></div>`
      : '';
    $('[data-history-pagination]').hidden = !data.total;
    $('[data-history-page]').textContent =
      `Página ${page} de ${data.pages} · ${data.total} partida(s)`;
    $('[data-history-prev]').disabled = page <= 1;
    $('[data-history-next]').disabled = page >= data.pages;
    root.querySelectorAll('[data-compare]').forEach(
      (button) =>
        (button.onclick = () => {
          opponent = button.dataset.compare;
          page = 1;
          load();
        }),
    );
  }
  async function load(autoSelect = false) {
    const token = ++generation;
    $('[data-history-status]').textContent = 'Consultando confrontos…';
    $('[data-history-filters]').disabled = true;
    $('[data-history-summary]').setAttribute('aria-busy', 'true');
    const query = new URLSearchParams({
      game,
      page: String(page),
      pageSize: '25',
      ...(player ? { player } : {}),
      ...(opponent ? { opponent } : {}),
    });
    try {
      const response = await fetch('/api/match-history?' + query, {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      });
      const data = await response.json();
      if (token !== generation) return;
      if (!response.ok)
        throw Error(data.error || 'Não foi possível consultar os confrontos.');
      if (autoSelect && data.players.length) {
        player =
          data.players.find((p) => p.rankingId === journey.trim().toUpperCase())?.id ||
          data.players[0].id;
        return load();
      }
      render(data);
      $('[data-history-status]').textContent = data.players.length
        ? 'Histórico atualizado · todos os meses.'
        : 'Nenhum jogador cadastrado nos torneios deste jogo.';
    } catch (error) {
      if (token !== generation) return;
      last = null;
      for (const key of ['summary', 'opponents', 'matches'])
        $(`[data-history-${key}]`).innerHTML = '';
      $('[data-history-pagination]').hidden = true;
      $('[data-history-status]').textContent =
        (error.message || 'Falha ao consultar o histórico.') +
        ' Use Atualizar histórico para tentar novamente.';
    } finally {
      if (token === generation) {
        $('[data-history-filters]').disabled = false;
        $('[data-history-summary]').setAttribute('aria-busy', 'false');
      }
    }
  }
  $('[data-history-player]').onchange = (event) => {
    player = event.target.value;
    opponent = '';
    page = 1;
    load();
  };
  $('[data-history-opponent]').onchange = (event) => {
    opponent = event.target.value;
    page = 1;
    load();
  };
  $('[data-history-refresh]').onclick = () => load(!player);
  $('[data-history-prev]').onclick = () => {
    if (page > 1) {
      page--;
      load();
    }
  };
  $('[data-history-next]').onclick = () => {
    if (last && page < last.pages) {
      page++;
      load();
    }
  };
  window.addEventListener('avalon-player-selection', (event) => {
    if (event.detail.game !== game) {
      game = event.detail.game;
      journey = event.detail.rankingId;
      player = opponent = '';
      page = 1;
      load(true);
    } else if (event.detail.rankingId && event.detail.rankingId !== journey) {
      journey = event.detail.rankingId;
      if (last?.players.some((p) => p.rankingId === journey)) {
        player = last.players.find((p) => p.rankingId === journey).id;
        opponent = '';
        page = 1;
        load();
      }
    }
  });
  load(true);
}
