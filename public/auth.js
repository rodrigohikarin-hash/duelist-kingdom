import { duelistKingdom as api } from './duelist-kingdom-provider.js';
import { OrganizerRegistration, PASSWORD_RULES, FormError, ACCOUNT_PATH, retryDelay } from './auth-flow.js';

const page = document.body.dataset.authPage;
const message = document.getElementById('auth-message');
const siteSignIn = document.getElementById('auth-site-signin');
const registration = new OrganizerRegistration(api);
const cooldowns = new Map();
const $ = id => document.getElementById(id);

function notify(text, kind = 'error', focus = false) {
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = !text;
  if (focus) { message.tabIndex = -1; message.focus(); }
}
function clearField(input) {
  input.setCustomValidity('');
  input.removeAttribute('aria-invalid');
  const error = document.querySelector(`[data-error-for="${input.name}"]`);
  if (error) error.textContent = '';
}
function showError(error) {
  if (error instanceof FormError) {
    let first;
    for (const [name, text] of Object.entries(error.fields)) {
      const input = name === 'inviteToken' ? $('invite-token') : $('register-form')?.elements.namedItem(name);
      if (!input) continue;
      input.setCustomValidity(text);
      input.setAttribute('aria-invalid', 'true');
      const hint = document.querySelector(`[data-error-for="${name}"]`);
      if (hint) hint.textContent = text;
      first ??= input;
    }
    first?.focus();
  }
  siteSignIn.hidden = !(error.status === 401 && error.code === 'UNAUTHORIZED');
  notify(error.message || 'Não foi possível concluir. Tente novamente.', 'error', !(error instanceof FormError));
}
function startCooldown(button, error) {
  const label = button.dataset.label;
  const until = Date.now() + retryDelay(error.retryAfter) * 1000;
  const update = () => {
    const remaining = Math.ceil((until - Date.now()) / 1000);
    if (remaining <= 0) {
      clearInterval(cooldowns.get(button));
      cooldowns.delete(button);
      button.disabled = false;
      button.textContent = label;
    } else {
      button.disabled = true;
      button.textContent = `Tente novamente em ${remaining}s`;
    }
  };
  cooldowns.set(button, setInterval(update, 1000));
  update();
}
function bindSubmit(form, button, pendingLabel, action) {
  if (!form || !button) return;
  button.dataset.label = button.textContent;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled || !form.reportValidity()) return;
    button.disabled = true;
    button.textContent = pendingLabel;
    notify('');
    try { await action(Object.fromEntries(new FormData(form))); }
    catch (error) {
      showError(error);
      if (error.status === 429) startCooldown(button, error);
    } finally {
      if (!cooldowns.has(button)) { button.disabled = false; button.textContent = button.dataset.label; }
    }
  });
}

document.querySelectorAll('input, textarea').forEach(input => input.addEventListener('input', () => clearField(input)));
document.querySelectorAll('[data-password-toggle]').forEach(button => button.addEventListener('click', () => {
  const input = $(button.dataset.passwordToggle);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.textContent = show ? 'Ocultar' : 'Mostrar';
  button.setAttribute('aria-pressed', String(show));
  button.setAttribute('aria-label', `${show ? 'Ocultar' : 'Mostrar'} ${input.name === 'passwordConfirmation' ? 'confirmação de senha' : 'senha'}`);
}));

function renderInvite() {
  const invite = registration.invite;
  $('invite-form').hidden = !!invite;
  $('invite-success').hidden = !invite;
  $('register-form').hidden = !invite;
  if (invite) {
    const expires = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(invite.expiresAt));
    $('invite-details').textContent = `Convite validado. Válido até ${expires} (horário de Brasília).`;
  }
}
if (page === 'register') {
  $('invite-token').addEventListener('input', () => registration.clearInvite());
  $('change-invite').addEventListener('click', () => {
    registration.clearInvite(); renderInvite(); notify(''); $('invite-token').focus();
  });
  bindSubmit($('invite-form'), $('invite-submit'), 'Validando convite…', async values => {
    const invite = await registration.validateInvite(values.inviteToken);
    if (invite) { renderInvite(); $('register-name').focus(); }
  });
  $('register-password').addEventListener('input', event => {
    for (const rule of PASSWORD_RULES) document.querySelector(`[data-rule="${rule.key}"]`).dataset.met = String(rule.test(event.target.value));
    clearField($('register-confirmation'));
  });
  bindSubmit($('register-form'), $('register-submit'), 'Criando sua conta…', async values => {
    try {
      await registration.register(values);
      $('register-form').reset();
      $('invite-token').value = '';
      location.replace(ACCOUNT_PATH);
    } catch (error) {
      if (!registration.invite) renderInvite();
      throw error;
    }
  });
}
bindSubmit($('login-form'), $('login-submit'), 'Entrando…', async values => {
  await api.login(values.email.trim().toLowerCase(), values.password);
  $('login-password').value = '';
  location.replace(ACCOUNT_PATH);
});

let googleSetup;
async function setupGoogle() {
  const status = document.querySelector('[data-google-status]');
  const container = document.querySelector('[data-google-button]');
  if (!status || !container) return;
  if (googleSetup) return googleSetup;
  googleSetup = (async () => {
    try {
      const response = await fetch('/api/auth-config', { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
      const config = await response.json();
      if (!response.ok) throw Object.assign(Error(config.message || 'Não foi possível verificar o acesso com Google.'), { status: response.status, code: config.code });
      const clientId = config.data?.googleClientId;
      if (!clientId) { status.textContent = 'O acesso de jogadores com Google ainda não está disponível.'; return; }
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client?hl=pt-BR';
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(Error('Não foi possível carregar o acesso com Google. Atualize a página para tentar novamente.'));
        document.head.append(script);
      });
      google.accounts.id.initialize({
        client_id: clientId, auto_select: false,
        callback: async result => {
          if (!result.credential) { notify('O Google não concluiu a autenticação. Tente novamente.'); return; }
          status.textContent = 'Conectando sua conta…';
          try { await api.loginWithGoogle(result.credential); location.replace(ACCOUNT_PATH); }
          catch (error) { showError(error); status.textContent = 'Use o botão do Google para tentar novamente.'; }
        },
      });
      google.accounts.id.renderButton(container, { type: 'standard', theme: 'outline', size: 'large', text: page === 'register' ? 'signup_with' : 'signin_with', locale: 'pt-BR' });
      status.textContent = 'Sua senha do Google não é compartilhada com o Avalon.';
    } catch (error) { status.textContent = error.message; showError(error); }
  })();
  return googleSetup;
}

function selectRole(role, focus = false) {
  const player = role === 'player';
  for (const tab of document.querySelectorAll('[data-auth-role]')) {
    const selected = tab.dataset.authRole === (player ? 'player' : 'organizer');
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  $('organizer-panel').hidden = player;
  $('player-panel').hidden = !player;
  notify('');
  if (player) setupGoogle();
}
document.querySelectorAll('[data-auth-role]').forEach(tab => {
  tab.addEventListener('click', () => selectRole(tab.dataset.authRole));
  tab.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    selectRole(event.key === 'Home' ? 'organizer' : event.key === 'End' ? 'player' : tab.dataset.authRole === 'player' ? 'organizer' : 'player', true);
  });
});
if (page !== 'account') selectRole(new URLSearchParams(location.search).get('role') === 'player' ? 'player' : 'organizer');

async function restore() {
  if (page === 'account') {
    $('account-content').hidden = true;
    $('account-title').textContent = 'Verificando sua sessão…';
    $('account-retry').hidden = true;
    notify('');
  }
  try {
    await api.restoreSession();
    const user = api.user;
    if (page !== 'account') {
      if (user) location.replace(ACCOUNT_PATH);
      else if (new URLSearchParams(location.search).get('expired') === '1') notify('Sua sessão expirou. Entre novamente.', 'info');
      return;
    }
    if (!user) { location.replace('/login.html'); return; }
    $('account-title').textContent = `Olá, ${user.name}.`;
    $('account-name').textContent = user.name;
    $('account-email').textContent = user.email;
    $('account-role').textContent = user.role === 'ORGANIZER' ? 'Organizador' : 'Jogador';
    $('account-store-row').hidden = user.role !== 'ORGANIZER';
    $('account-store').textContent = user.storeName || 'Nenhuma loja vinculada';
    $('account-content').hidden = false;
  } catch (error) {
    if (page === 'account' && error.status === 401 && error.code === 'TOKEN_INVALID') {
      location.replace('/login.html?expired=1'); return;
    }
    if (page === 'account') { $('account-title').textContent = 'Não foi possível carregar sua conta.'; $('account-retry').hidden = false; }
    showError(error);
  }
}
$('account-logout')?.addEventListener('click', () => {
  api.logout(); $('account-content').hidden = true; location.replace('/login.html');
});
window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
restore();
