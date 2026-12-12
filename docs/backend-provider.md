# Provider do Duelist Kingdom

O site conecta ao servidor `https://duelist-kingdom-back.onrender.com` por um proxy do próprio Avalon em `/api/duelist-kingdom`. A página `/conexao.html`, disponível no rodapé inicial, verifica o banco pelo `/health` e permite conectar uma conta de organizador existente. A identidade do ChatGPT continua sendo exigida para acessar o proxy; ela não substitui o JWT do backend.

O provider está em `public/duelist-kingdom-provider.js`; o destino fixo, filtros de rota e transporte estão em `lib/duelist-kingdom-proxy.mjs`. O catch-all do framework apenas delega a esse módulo. Nenhuma dependência foi adicionada.

```js
import { duelistKingdom as api, BackendError } from '/duelist-kingdom-provider.js';

await api.restoreSession(); // Revalida uma sessão desta aba em GET /me, se houver.
await api.login(email, password); // Organizador.
// await api.loginWithGoogle(idToken); // ID token obtido pelo fluxo Google do site.
const { data: tournaments, meta } = await api.listTournaments({ active: true, pageSize: 20 });
const ranking = await api.getGameRanking(gameId, { month: '2026-12', page: 1 });
// ranking.data, ranking.meta, ranking.month, ranking.store, ranking.game e ranking.me.

try {
  await api.enrollSelf(tournamentId);
} catch (error) {
  if (error instanceof BackendError && error.code === 'PROFILE_INCOMPLETE') {
    // Direcionar ao formulário do perfil do jogador.
  }
}

// Ações restantes usam os mesmos contratos documentados do backend:
await api.request(`/tournaments/${tournamentId}/close-registration`, {
  method: 'POST', body: {},
});
await api.updateProfile({ name: 'Nome atualizado' }); // Substitui o JWT retornado.
api.logout(); // Remove a sessão desta aba; o servidor não tem rota de logout.
```

As respostas preservam o envelope completo `{data, ...}` e metadados. Não há retorno automático de `response.data`, para não perder os campos adicionais dos rankings. Erros expõem `status`, `code`, `message` e `retryAfter`. Um 403 por papel não encerra sessão; um 401 de chamada autenticada encerra apenas a sessão que enviou aquele token. Não há refresh nem repetição automática de escritas.

O singleton usa `sessionStorage`, quando disponível, para o token desta aba. Não grava a senha. Instâncias criadas com `new DuelistKingdomProvider()` usam só memória; é possível passar um storage compatível. Após navegação completa, chamar `restoreSession()` antes de apresentar conteúdo autenticado. A sessão de acesso ao Avalon e a conta do backend são independentes.

O proxy envia somente `Accept`, `Content-Type` quando há body e `Authorization` recebido do provider. Não repassa cookies nem identidade do ChatGPT ao Render, não segue redirecionamento e não aceita destino configurável pelo navegador. O caminho não inclui `/api` na origem: `/api/duelist-kingdom/tournaments` vira `/tournaments`. A geração administrativa de convites por `x-admin-key` não está exposta. O timeout é 75 segundos para comportar inicialização do Render; após falha incerta de escrita, consultar o estado antes de tentar novamente.

No transporte do Worker, `redirect: 'manual'` com rejeição explícita de respostas 3xx mantém a proibição de redirecionar credenciais e funciona na data de compatibilidade atual do site. O modo `error` do fetch do navegador permanece no cliente.

A integração adiciona o transporte e a sessão do backend. As telas existentes de loja/estoque e seus dados D1 continuam usando os serviços atuais. A sincronização de snapshots do aplicativo Windows por `/api/sync` não é oferecida por esse servidor e não faz parte deste provider.

Validação: `node --test tests/backend-provider.test.mjs`. O contexto completo das 51 rotas foi produzido na conversa de integração; mudanças posteriores no backend devem ser confrontadas com seus controllers e DTOs.
