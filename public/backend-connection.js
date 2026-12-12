import { duelistKingdom as api } from './duelist-kingdom-provider.js';

const status = document.getElementById('backend-status');
const checkButton = document.getElementById('backend-check');
const accountLinks = document.getElementById('backend-account-links');
const accountLink = document.getElementById('backend-account');
const session = document.getElementById('backend-session');
const message = document.getElementById('backend-message');
const logout = document.getElementById('backend-logout');
const siteSignIn = document.getElementById('backend-site-signin');

function renderSession() {
  const user = api.user;
  accountLinks.hidden = !!user;
  accountLink.hidden = !user;
  logout.hidden = !user;
  session.textContent = user
    ? `${user.name} · ${user.role === 'ORGANIZER' ? 'Organizador' : 'Jogador'}${user.storeName ? ` · ${user.storeName}` : ''}`
    : 'Nenhuma conta do servidor conectada.';
}
async function check() {
  checkButton.disabled = true;
  status.textContent = 'Verificando conexão… O servidor pode levar um minuto para iniciar.';
  try {
    const result = await api.health();
    status.textContent = result.data?.status === 'ok' ? 'Servidor conectado e banco de dados disponível.' : 'Servidor respondeu. Verifique a disponibilidade do banco.';
    siteSignIn.hidden = true;
  } catch (error) {
    status.textContent = error.message;
    siteSignIn.hidden = error.status !== 401;
  }
  finally { checkButton.disabled = false; }
}
api.addEventListener('sessionchange', renderSession);
checkButton.addEventListener('click', check);
logout.addEventListener('click', () => { api.logout(); message.textContent = 'Conta do servidor desconectada neste navegador.'; });
check();
try { await api.restoreSession(); } catch (error) { message.textContent = error.message; }
renderSession();
