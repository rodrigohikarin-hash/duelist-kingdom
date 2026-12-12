export function publicAuthConfig(request, config = {}) {
  if (!request.headers.get('oai-authenticated-user-id')) {
    return Response.json({ message: 'Entre no Avalon para continuar.', code: 'UNAUTHORIZED' }, {
      status: 401, headers: { 'Cache-Control': 'no-store' },
    });
  }
  const value = config.GOOGLE_CLIENT_ID;
  const googleClientId = typeof value === 'string' && /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(value) ? value : null;
  return Response.json({ data: { googleClientId } }, { headers: { 'Cache-Control': 'no-store' } });
}
