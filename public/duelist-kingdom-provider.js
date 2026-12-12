const PREFIX = '/api/duelist-kingdom';
const SESSION_KEY = 'avalon.duelist-kingdom.session.v1';

export class BackendError extends Error {
  constructor(message, { status = 0, code = 'NETWORK_ERROR', retryAfter = null } = {}) {
    super(message);
    this.name = 'BackendError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

// Preserva o envelope completo: rankings paginados também têm month/store/game/me.
export class DuelistKingdomProvider extends EventTarget {
  #token = null;
  #user = null;
  #fetch;
  #storage;
  #generation = 0;

  constructor({ fetchImpl = globalThis.fetch.bind(globalThis), storage = null } = {}) {
    super();
    this.#fetch = fetchImpl;
    this.#storage = storage;
  }

  get user() { return this.#user ? { ...this.#user } : null; }
  get authenticated() { return this.#token !== null; }

  #emit() { this.dispatchEvent(new Event('sessionchange')); }
  #save(token, user) {
    this.#token = token;
    this.#user = user;
    try { this.#storage?.setItem(SESSION_KEY, token); } catch { /* Sessão em memória. */ }
    this.#emit();
  }
  logout() {
    this.#generation++;
    this.#token = null;
    this.#user = null;
    try { this.#storage?.removeItem(SESSION_KEY); } catch { /* Storage indisponível. */ }
    this.#emit();
  }

  async request(path, { method = 'GET', query, body, signal, anonymous = false } = {}) {
    if (typeof path !== 'string' || !/^\/[a-z0-9][a-z0-9/:-]*$/i.test(path) ||
        path.includes('//') || path.includes('..')) {
      throw new TypeError('Use um caminho de rota, como /tournaments.');
    }
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) params.set(key, String(value));
    }
    const token = anonymous ? null : this.#token;
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await this.#fetch(`${PREFIX}${path}${params.size ? `?${params}` : ''}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        signal, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new BackendError('Não foi possível conectar ao backend.');
    }
    let payload;
    try { payload = await response.json(); } catch {
      throw new BackendError('Resposta inválida do servidor.', { status: response.status, code: 'EXTERNAL_ERROR' });
    }
    if (!response.ok) {
      // Uma resposta antiga não pode encerrar uma sessão iniciada depois dela.
      if (response.status === 401 && token && token === this.#token) this.logout();
      throw new BackendError(
        typeof payload?.message === 'string' ? payload.message : 'A solicitação foi recusada.',
        { status: response.status, code: payload?.code ?? 'EXTERNAL_ERROR', retryAfter: response.headers.get('retry-after') },
      );
    }
    if (!payload || typeof payload !== 'object' || !Object.hasOwn(payload, 'data')) {
      throw new BackendError('Contrato de resposta incompatível.', { status: response.status, code: 'EXTERNAL_ERROR' });
    }
    return payload;
  }

  async #authenticate(path, body) {
    const generation = ++this.#generation;
    const response = await this.request(path, { method: 'POST', body, anonymous: true });
    const { accessToken, user } = response.data ?? {};
    if (typeof accessToken !== 'string' || !accessToken || !user?.id) {
      throw new BackendError('Sessão inválida retornada pelo servidor.', { code: 'EXTERNAL_ERROR' });
    }
    if (generation === this.#generation) this.#save(accessToken, user);
    return response;
  }
  login(email, password) { return this.#authenticate('/auth/login', { email, password }); }
  loginWithGoogle(idToken) { return this.#authenticate('/auth/google', { idToken }); }
  registerOrganizer(body) { return this.#authenticate('/auth/register/organizer', body); }
  validateInvite(token) {
    return this.request('/auth/organizer-invites/validate', { method: 'POST', body: { token }, anonymous: true });
  }
  async restoreSession() {
    const generation = this.#generation;
    let token;
    try { token = this.#storage?.getItem(SESSION_KEY); } catch { return null; }
    if (!token) {
      if (this.#storage && this.#token) this.logout();
      return null;
    }
    this.#token = token;
    const response = await this.getMe();
    if (generation === this.#generation && this.#token === token) {
      const me = response.data;
      this.#save(token, {
        id: me.id, name: me.name, email: me.email, role: me.role,
        playerId: me.player?.id ?? null, storeId: me.store?.id ?? null,
        storeName: me.store?.name ?? null,
      });
    }
    return response;
  }
  health(options = {}) { return this.request('/health', { ...options, anonymous: true }); }
  getMe() { return this.request('/me'); }
  getActiveTournament() { return this.request('/me/tournament'); }
  listMatches(limit = 10) { return this.request('/me/matches', { query: { limit } }); }
  listGames(query) { return this.request('/games', { query }); }
  getGameRulesets(gameId) { return this.request(`/games/${gameId}/rulesets`); }
  listStores(query) { return this.request('/stores', { query }); }
  listTournamentTypes(query) { return this.request('/tournament-types', { query }); }
  listPlayers(query) { return this.request('/players', { query }); }
  listTournaments(query) { return this.request('/tournaments', { query }); }
  getTournament(id) { return this.request(`/tournaments/${id}`); }
  createTournament(body) { return this.request('/tournaments', { method: 'POST', body }); }
  listRounds(id) { return this.request(`/tournaments/${id}/rounds`); }
  getRound(id, round) { return this.request(`/tournaments/${id}/rounds/${round}`); }
  getStandings(id, query) { return this.request(`/tournaments/${id}/standings`, { query }); }
  getRankings(query) { return this.request('/rankings', { query }); }
  getGameRanking(gameId, query) { return this.request(`/rankings/games/${gameId}`, { query }); }
  enrollSelf(id) { return this.request(`/tournaments/${id}/players/me`, { method: 'POST' }); }
  withdrawSelf(id) { return this.request(`/tournaments/${id}/players/me`, { method: 'DELETE' }); }
  reportResult(id, round, table, body) {
    return this.request(`/tournaments/${id}/rounds/${round}/tables/${table}/report`, { method: 'POST', body });
  }
  contestResult(id, round, table) {
    return this.request(`/tournaments/${id}/rounds/${round}/tables/${table}/contest`, { method: 'POST' });
  }
  async updateProfile(body) {
    const token = this.#token;
    const response = await this.request('/me/profile', { method: 'PATCH', body });
    if (token && token === this.#token && response.data?.accessToken) {
      this.#save(response.data.accessToken, { ...this.#user, name: response.data.profile.name });
    }
    return response;
  }
}

let storage = null;
try { storage = globalThis.sessionStorage ?? null; } catch { /* Contexto sem storage. */ }
export const duelistKingdom = new DuelistKingdomProvider({ storage });
