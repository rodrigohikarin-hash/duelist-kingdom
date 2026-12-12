/*
 * Auxiliares da interface. Escape dados variáveis antes de incluí-los em HTML
 * para que nomes e textos sejam exibidos como conteúdo, sem executar marcação.
 */
export const $ = (selector) => document.querySelector(selector);
export const $$ = (selector) => [...document.querySelectorAll(selector)];

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

export function escapeOptionalHtml(value) {
  return escapeHtml(value ?? '');
}
