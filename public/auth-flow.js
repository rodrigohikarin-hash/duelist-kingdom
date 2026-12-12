export const PASSWORD_RULES = [
  { key: 'length', label: 'Pelo menos 10 caracteres', test: value => value.length >= 10 },
  { key: 'uppercase', label: 'Uma letra maiúscula', test: value => /[A-Z]/.test(value) },
  { key: 'lowercase', label: 'Uma letra minúscula', test: value => /[a-z]/.test(value) },
  { key: 'number', label: 'Um número', test: value => /[0-9]/.test(value) },
  { key: 'symbol', label: 'Um símbolo', test: value => /[^A-Za-z0-9]/.test(value) },
];

export class FormError extends Error {
  constructor(fields) {
    super(Object.values(fields)[0]);
    this.name = 'FormError';
    this.fields = fields;
  }
}

export function registrationPayload(values, inviteToken) {
  const payload = {
    inviteToken,
    name: String(values.name ?? '').trim(),
    storeName: String(values.storeName ?? '').trim(),
    email: String(values.email ?? '').trim().toLowerCase(),
    password: String(values.password ?? ''),
    passwordConfirmation: String(values.passwordConfirmation ?? ''),
  };
  const fields = {};
  for (const [key, label] of [['name', 'Seu nome'], ['storeName', 'Nome da loja']]) {
    if (payload[key].length < 2 || payload[key].length > 120) fields[key] = `${label} deve ter de 2 a 120 caracteres.`;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) fields.email = 'Informe um e-mail válido.';
  if (!PASSWORD_RULES.every(rule => rule.test(payload.password))) fields.password = 'A senha precisa atender a todos os requisitos.';
  if (payload.password !== payload.passwordConfirmation) fields.passwordConfirmation = 'As senhas não conferem.';
  if (Object.keys(fields).length) throw new FormError(fields);
  return payload;
}

export const ACCOUNT_PATH = '/conta.html';

export function retryDelay(retryAfter, now = Date.now()) {
  if (/^\d+$/.test(retryAfter ?? '')) return Math.max(1, Math.min(300, Number(retryAfter)));
  const date = Date.parse(retryAfter ?? '');
  return Number.isFinite(date) ? Math.max(1, Math.min(300, Math.ceil((date - now) / 1000))) : 60;
}

export class OrganizerRegistration {
  #api;
  #generation = 0;
  #invite = null;
  constructor(api) { this.#api = api; }
  get invite() { return this.#invite ? { ...this.#invite } : null; }
  clearInvite() { this.#generation++; this.#invite = null; }
  async validateInvite(value) {
    const token = value.trim();
    this.clearInvite();
    const generation = this.#generation;
    if (!token) throw new FormError({ inviteToken: 'Informe o código de convite.' });
    const { data } = await this.#api.validateInvite(token);
    if (generation !== this.#generation) return null;
    if (data?.valid !== true || !Number.isFinite(Date.parse(data.expiresAt)) || Date.parse(data.expiresAt) <= Date.now()) {
      throw new FormError({ inviteToken: 'O convite está inválido ou expirado.' });
    }
    this.#invite = { token, expiresAt: data.expiresAt };
    return this.invite;
  }
  async register(values) {
    const invite = this.#invite;
    if (!invite || Date.parse(invite.expiresAt) <= Date.now()) {
      this.clearInvite();
      throw new FormError({ inviteToken: 'Valide um convite válido antes de criar a conta.' });
    }
    const body = registrationPayload(values, invite.token);
    try {
      const response = await this.#api.registerOrganizer(body);
      this.clearInvite();
      return response;
    } catch (error) {
      if (['INVITE_INVALID', 'INVITE_USED'].includes(error.code)) this.clearInvite();
      throw error;
    }
  }
}
