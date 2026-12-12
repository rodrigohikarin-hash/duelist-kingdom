import { escapeOptionalHtml as esc } from './ui/dom.js';
import {
  EXTRA_GAMES,
  EXTRA_CUT_RULES,
  needsGameScore,
  validateExtra,
  gundamSwissEnded,
} from './game-rules.mjs';
import { validateEvent } from './ranking-core.mjs';
import { swissComplete, cutMatches } from './top-cut.mjs';
import { swissStandings } from './swiss-core.mjs';
import { resolveFinalTies } from './final-ties.mjs';
export const isExtra = (game) => Object.hasOwn(EXTRA_GAMES, game);
export function initExtraForm(form, game) {
  let box = form.querySelector('[data-extra-game]');
  if (!box) {
    box = document.createElement('fieldset');
    box.dataset.extraGame = '';
    form.querySelector('[name=format]').closest('label').after(box);
  }
  box.hidden = box.disabled = !isExtra(game);
  box.innerHTML = '';
  form.elements.capacity.min = game === 'magic' ? '8' : '4';
  form.elements.roundMinutes.min = game === 'magic' ? '40' : '1';
  form.elements.roundMinutes.max = game === 'gundam' ? '30' : '180';
  if (!isExtra(game)) return;
  box.innerHTML = `<legend>Diretrizes de ${esc(EXTRA_GAMES[game].name)}</legend><p>${esc(EXTRA_CUT_RULES[game].note)}</p><label>Regulamento anunciado do evento<input name="rulesReference" required minlength="8" maxlength="500" placeholder="Documento, versão e condições anunciadas"></label>${game === 'riftbound' ? '<label>Convenção anunciada dos percentuais<select name="percentageModel"><option value="wins">Vitórias / partidas e jogos, sem piso</option><option value="points33">Pontos / pontos possíveis, piso 33%</option></select></label><p>A convenção e o plano são escolhas anunciadas do evento; não são uma fórmula universal da Riot.</p>' : ''}${game === 'gundam' ? '<label>Encerramento do suíço<select name="stopAtUndefeated"><option value="false">Quantidade fixa de rodadas</option><option value="true">Encerrar quando houver um único invicto</option></select></label>' : ''}<a href="${EXTRA_GAMES[game].link}" target="_blank" rel="noopener">Consultar diretrizes oficiais</a>`;
}
export function readExtraForm(form, event) {
  if (!isExtra(event.game)) return;
  event.rulesReference = form.elements.rulesReference.value.trim();
  if (event.game === 'riftbound')
    event.percentageModel = form.elements.percentageModel.value;
  if (event.game === 'gundam')
    event.stopAtUndefeated = form.elements.stopAtUndefeated.value === 'true';
  validateExtra(event);
}
export function scoreEditor(event, match, index, disabled = false) {
  if (!needsGameScore(event)) return '';
  return `<form class="game-score-editor" data-score-match="${index}"><fieldset ${disabled ? 'disabled' : ''}><legend>Resultado e placar por jogos · Mesa ${match.table}</legend><label>Resultado<select name="result"><option value="">Pendente</option><option value="a" ${match.result === 'a' ? 'selected' : ''}>Vitória de A</option><option value="b" ${match.result === 'b' ? 'selected' : ''}>Vitória de B</option>${match.phase !== 'cut' ? `<option value="draw" ${match.result === 'draw' ? 'selected' : ''}>Empate</option>` : ''}</select></label><label>Jogos de A<input name="gamesA" type="number" min="0" max="2" required value="${match.gamesA ?? 0}"></label><label>Jogos de B<input name="gamesB" type="number" min="0" max="2" required value="${match.gamesB ?? 0}"></label><label>Jogos empatados<input name="gameDraws" type="number" min="0" max="99" required value="${match.gameDraws ?? 0}"></label><button type="submit" class="secondary">Salvar resultado</button></fieldset></form>`;
}
export function bindScoreEditors(container, event, save, notify) {
  container.querySelectorAll('[data-score-match]').forEach(
    (form) =>
      (form.onsubmit = (action) => {
        action.preventDefault();
        const index = Number(form.dataset.scoreMatch),
          candidate = structuredClone(event),
          match = candidate.matches[index];
        match.result = form.elements.result.value;
        if (match.result) {
          match.gamesA = Number(form.elements.gamesA.value);
          match.gamesB = Number(form.elements.gamesB.value);
          match.gameDraws = Number(form.elements.gameDraws.value);
        } else for (const key of ['gamesA', 'gamesB', 'gameDraws']) delete match[key];
        for (const key of ['tieOrder', 'tieDecisions', 'tieApprovedAt'])
          delete candidate[key];
        try {
          validateEvent(candidate);
          Object.assign(event, candidate);
          save();
          notify('Resultado e placar por jogos salvos.');
        } catch (error) {
          notify(error.message);
        }
      }),
  );
}
export function renderExtraRules(event, container, { save, notify }) {
  if (!event || !isExtra(event.game)) return;
  const panel = document.createElement('section');
  panel.className = 'panel extra-event-rules';
  panel.innerHTML = `<h3>Regulamento deste evento</h3><p>${esc(event.rulesReference || '')}</p>${event.game === 'riftbound' ? `<p>Percentuais: ${event.percentageModel === 'wins' ? 'vitórias, sem piso' : 'pontos, piso de 33%'}.</p>` : ''}${event.game === 'gundam' ? `<p>${event.stopAtUndefeated ? 'Suíço variável: encerrar com um único invicto.' : 'Rodadas fixas anunciadas.'}${gundamSwissEnded(event) ? ' Critério de único invicto atingido.' : ''}</p>` : ''}`;
  if (event.tieOrder)
    panel.insertAdjacentHTML(
      'beforeend',
      `<p>Empates homologados em ${esc(event.tieApprovedAt || 'registro salvo')}.</p>${(event.tieDecisions || []).map((d) => `<p>${esc(d.method)}: ${d.players.map((id) => esc(event.players.find((p) => p.id === id)?.name || id)).join(' · ')}</p>`).join('')}`,
    );
  else if (
    ['riftbound', 'gundam'].includes(event.game) &&
    event.status === 'live' &&
    !cutMatches(event).length &&
    swissComplete(event) &&
    swissStandings(event).some((p) => p.tied) &&
    document.body.dataset.storeRole !== 'judge'
  ) {
    panel.insertAdjacentHTML(
      'beforeend',
      '<p>Empates completos precisam de homologação. Em Gundam, o confronto direto é usado quando aplicável; os demais casos usam sorteio de posição. Os resultados das partidas não mudam.</p><button type="button" class="secondary" data-resolve-ties>Homologar empates finais</button>',
    );
    panel.querySelector('[data-resolve-ties]').onclick = () => {
      if (
        !confirm(
          'Homologar os empates completos e salvar as posições? O sorteio não altera os resultados das partidas.',
        )
      )
        return;
      try {
        Object.assign(event, resolveFinalTies(event));
        save();
        notify('Desempates homologados e salvos.');
      } catch (error) {
        notify(error.message);
      }
    };
  }
  container.prepend(panel);
}
