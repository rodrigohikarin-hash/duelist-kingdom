import { googleAvailability, startGoogle } from './google-access.js';
const $ = (id) => document.getElementById(id);
let busy = false;
function mode(signup) {
  if (busy) return;
  $('loginForm').hidden = signup;
  $('signupForm').hidden = !signup;
  $('showLogin').setAttribute('aria-pressed', String(!signup));
  $('showSignup').setAttribute('aria-pressed', String(signup));
  $('loginStatus').textContent = '';
}
$('showLogin').onclick = () => mode(false);
$('showSignup').onclick = () => mode(true);
async function send(event, signup) {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget,
    body = Object.fromEntries(new FormData(form));
  if (signup && body.password !== body.confirmation) {
    $('loginStatus').textContent = 'As senhas precisam ser iguais.';
    return;
  }
  delete body.confirmation;
  if (!signup) body.rememberMe = $('rememberMe').checked;
  busy = true;
  form.querySelector('button').disabled = true;
  $('loginStatus').textContent = signup ? 'Criando sua conta…' : 'Entrando no Avalon…';
  try {
    const r = await fetch(
      '/api/avalon-auth/' + (signup ? 'sign-up/email' : 'sign-in/email'),
      {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    const d = await r.json();
    if (!r.ok)
      throw Error(
        r.status === 429
          ? 'Muitas tentativas. Aguarde um minuto antes de tentar novamente.'
          : r.status === 401
            ? 'E-mail ou senha inválidos.'
            : d.message || d.error || 'Não foi possível entrar. Confira os dados.',
      );
    form.reset();
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel('avalon-auth');
      channel.postMessage('changed');
      channel.close();
    }
    const target = new URLSearchParams(location.search).get('returnTo');
    location.replace(
      target?.startsWith('/') && !target.startsWith('//') && !target.includes('\\')
        ? target
        : '/conta',
    );
  } catch (e) {
    $('loginStatus').textContent = e.message;
    $('loginStatus').classList.add('error');
  } finally {
    busy = false;
    form.querySelector('button').disabled = false;
  }
}
$('loginForm').onsubmit = (e) => send(e, false);
$('signupForm').onsubmit = (e) => send(e, true);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
  document
    .querySelectorAll('input[type=password]')
    .forEach((input) => (input.value = ''));
});

if (new URLSearchParams(location.search).get('cadastro') === '1') mode(true);
if (
  new URLSearchParams(location.search).has('error') ||
  new URLSearchParams(location.search).get('google') === 'erro'
)
  $('loginStatus').textContent =
    'O Google não concluiu a entrada. Se já possui conta Avalon, entre com sua senha e vincule o Google em Minha conta.';
googleAvailability()
  .then((enabled) => {
    $('googleSignIn').disabled = !enabled;
    $('googleStatus').textContent = enabled
      ? 'Escolha sua conta na página segura do Google.'
      : 'O acesso Google está aguardando configuração pela administração.';
  })
  .catch((e) => {
    $('googleStatus').textContent = e.message;
  });
$('googleSignIn').onclick = async () => {
  if (busy) return;
  busy = true;
  $('googleSignIn').disabled = true;
  try {
    await startGoogle();
  } catch (e) {
    $('googleStatus').textContent = e.message;
    busy = false;
    $('googleSignIn').disabled = false;
  }
};
