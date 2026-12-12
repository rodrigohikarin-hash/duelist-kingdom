# Contas Avalon e permissões

O site utiliza contas próprias do Avalon, com Better Auth e sessões armazenadas no D1. A entrada principal é `/entrar`; `/conta` mostra a conta autenticada e `/jogador` exige sessão. O login pelo ChatGPT deixou de ser a entrada dos jogadores.

Cada conta tem um identificador permanente. Jogadores acessam seus próprios dados; lojas e equipes ficam limitadas aos vínculos e permissões validados no servidor. Trocar apenas um identificador enviado pelo navegador não concede acesso a outra conta. Convites concedem funções da loja conforme as regras do servidor.

As senhas são protegidas pela biblioteca de autenticação. Os cookies de sessão usam HttpOnly, Secure e SameSite=Lax. As sessões expiram e são verificadas no banco; o servidor aplica limitação de tentativas e valida a origem das operações de escrita. Nenhuma senha ou chave de produção acompanha este repositório.

## Google

O Google é outra forma de entrar na mesma conta Avalon. Para uma conta existente, entre primeiro com a senha Avalon e escolha **Vincular minha conta Google**, usando o mesmo e-mail. A união automática apenas por coincidência de e-mail está desativada. Uma nova conta Google cria um jogador sem permissões de equipe.

Consulte [GOOGLE-OAUTH.md](../GOOGLE-OAUTH.md) para as variáveis de ambiente, callback e testes. A vinculação e o login reais do proprietário ainda precisam ser concluídos manualmente; testes automatizados utilizam respostas Google simuladas.

## Servidor Duelist Kingdom

O provider e o proxy para `https://duelist-kingdom-back.onrender.com` continuam disponíveis para a integração legada. Essa conta remota é separada da conta Avalon. Os contratos de cadastro por convite e autenticação do servidor externo estão em [backend-provider.md](backend-provider.md). Uma conta no backend externo não concede automaticamente permissões no D1 do Avalon.

## Verificação

Execute `npm test` na raiz. Os testes verificam identidade estável, isolamento entre lojas e jogadores, sessões, convites, vínculo Google e o provider. `scripts/check-account-routes.mjs` verifica os caminhos de conta e jogador, incluindo redirecionamentos antigos.
