# Acesso Google do Avalon

O site usa a própria conta Avalon. O Google apenas oferece outra forma de entrar.

## Configuração no Google Auth Platform

Use um projeto Google Cloud controlado pelo proprietário do Avalon.

- Nome do aplicativo: Avalon Tournament Store Manager.
- Público: externo, pois os jogadores podem usar contas Google pessoais.
- Cliente OAuth: Aplicativo da Web.
- Origem JavaScript: `https://duel-arena-tcg-hikari.rodrigohikarin.chatgpt.site`
- URI de redirecionamento autorizada: `https://duel-arena-tcg-hikari.rodrigohikarin.chatgpt.site/api/avalon-auth/callback/google`
- A integração pede somente `openid`, `email` e `profile`.
- Durante o modo de testes do Google, cadastre os e-mails que poderão testar. Para liberar a todos os jogadores, conclua a configuração de público/produção no Google.

Baixe o JSON do cliente Web e guarde-o em local privado. Não cole o Client Secret em chats, páginas ou código-fonte.

Configure no servidor Sites, por ferramenta nativa de variáveis de ambiente:

- `AVALON_GOOGLE_CLIENT_ID`: client_id do cliente Web.
- `AVALON_GOOGLE_CLIENT_SECRET`: client_secret, marcado como segredo.

Mantenha `AVALON_AUTH_SECRET` e `AVALON_AUTH_URL`. Publique novamente após configurar as variáveis. Nenhuma chave do Google fica no HTML ou no repositório.

## Como testar

1. Sem sessão, abra `/entrar` e escolha Entrar com Google.
2. Para uma conta Avalon já existente, primeiro entre com a senha Avalon, abra Minha conta e use Vincular minha conta Google com o mesmo e-mail.
3. Confira o vínculo em Minha conta. Saia e entre novamente com Google: o identificador, créditos e acessos devem permanecer iguais.
4. Uma conta Google nova cria um jogador sem acesso de equipe. A loja concede o vínculo por convite próprio.
5. Cancelar o Google deve retornar uma orientação, sem conceder acesso.

A vinculação automática por coincidência de e-mail está desativada. As validações de código OAuth, PKCE, state, cookies e assinatura do Google são realizadas pelo Better Auth. Os tokens OAuth persistidos são criptografados com o segredo do servidor. O sistema não solicita acesso a Gmail, Drive ou contatos.

Sem as duas variáveis, os botões permanecem desativados e informam que aguardam configuração. Isso não representa um login Google já ativado.

## Verificação automatizada

`tests/google-avalon.test.mjs` executa o fluxo real da biblioteca com as respostas e chaves do Google simuladas apenas dentro do processo de testes. Ele cobre vínculo, login posterior, conta nova, proteção contra união implícita, saldo preservado e state inválido. O teste não substitui a autorização de uma conta Google real após configurar o cliente oficial.

Referência: https://better-auth.com/docs/authentication/google

## Aviso aprovado

Em 12 de dezembro de 2026 o responsável autorizou publicar o aviso em `/privacidade.html`. A entrada e a área da conta incluem o link. A liberação geral no Google depende da conclusão do branding e de eventual verificação exigida pela plataforma.
