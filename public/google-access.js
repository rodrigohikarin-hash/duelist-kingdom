export async function googleAvailability() {
  const r = await fetch('/api/avalon-auth/providers', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!r.ok) throw Error('Não foi possível conferir o acesso Google.');
  return (await r.json()).googleEnabled === true;
}
export async function startGoogle(link = false, accountId) {
  const r = await fetch('/api/avalon-auth/' + (link ? 'link-social' : 'sign-in/social'), {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(accountId?{'X-Avalon-Account':accountId}:{}) },
    body: JSON.stringify({ provider: 'google' }),
  });
  const d = await r.json();
  if (!r.ok)
    throw Error(
      r.status === 401
        ? 'Entre novamente com sua senha Avalon antes de vincular o Google.'
        : r.status === 429
          ? 'Muitas tentativas. Aguarde um minuto.'
          : typeof d.error === 'string'
            ? d.error
            : 'Não foi possível iniciar o acesso Google.',
    );
  const url = new URL(d.url);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'accounts.google.com' ||
    url.username ||
    url.password
  )
    throw Error('Endereço de autenticação inválido.');
  location.assign(url.href);
}
