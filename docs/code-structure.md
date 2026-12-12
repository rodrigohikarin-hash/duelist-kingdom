# Organização do código

## JavaScript da aplicação

- `app/api/*/route.js`: entrada HTTP e bindings da hospedagem.
- `lib/events-service.js`: leitura e gravação dos torneios, revisão de dados e permissões.
- `lib/league-service.js`: lojas, inscrições, presença, fidelidade e confirmação de resultados.
- `lib/store-access.js`: identidade da conta e acesso à loja.
- `lib/shop-service.js`: catálogo, estoque e carteiras de créditos por loja.
- `public/shop.js` e `public/shop.css`: gestão comercial e saldo do jogador.
- `lib/swiss-core.mjs`: pareamentos manuais/automáticos e classificação suíça.
- `lib/top-cut.mjs`: plano, seeds, progressão e integridade da chave eliminatória.
- `lib/ranking.mjs` e `lib/monthly-titles.mjs`: ranking e títulos mensais.
- `public/app-main.js`: painel do organizador.
- `public/league.js` e `public/player.js`: loja e espaço do jogador.
- `public/top-cut-ui.js`: configuração e apresentação do corte eliminatório.
- `public/ui/dom.js`: seletores e escape de HTML compartilhados pela interface.

As páginas HTML e os estilos CSS ficam separados da lógica. Templates HTML
dentro de JavaScript usam o comentário `/* HTML */` para que o formatador
organize também sua marcação.

## Uma origem para as regras

O servidor importa os módulos de `lib/`. O navegador precisa das mesmas regras
em `public/`, que é a pasta de recursos estáticos. As cópias são sincronizadas
por `npm run sync:core`; evite editá-las diretamente. O comando também mantém
`public/index.html` igual a `app/entrada.html`.

`npm run format` sincroniza automaticamente essas cópias. `npm run format:check`
detecta diferenças, além de verificar a formatação. A biblioteca QR Code e as
ilustrações não são reformatadas como código de aplicação.

## Manutenção

Os arquivos principais têm comentários em português sobre sua responsabilidade
e sobre regras que precisam ser preservadas. Os comentários explicam o motivo
das validações; não substituem a leitura do código nem os testes.

Para localizar uma correção:

| Problema | Comece por |
| --- | --- |
| Pontos ou títulos mensais | `lib/ranking.mjs` e `lib/monthly-titles.mjs` |
| Pareamentos, revanche ou bye | `lib/swiss-core.mjs` |
| Chave e avanço no Top Cut | `lib/top-cut.mjs` |
| Classificação Yu-Gi-Oh! por BBB/CCC/DDD | `public/standings.js` |
| Acesso indevido a uma loja | `lib/store-access.js` e `lib/league-service.js` |
| Torneio não salva ou apresenta conflito | `public/cloud.js` e `lib/events-service.js` |
| Inscrição, presença, resgate ou confirmação de resultado | `lib/league-service.js` |
| Apresentação de dados na tela | `public/app-main.js`, `public/league.js` ou `public/player.js` |
| Produto, SKU, quantidade, saldo ou extrato comercial | `lib/shop-service.js` e `public/shop.js` |

Na gestão comercial, valores em reais são armazenados como inteiros em centavos.
As carteiras de clientes usam a unidade `brl`; créditos do sistema usam `event`;
movimentações de estoque usam `stock`. Não misture essas unidades com os pontos
de fidelidade. Produtos podem ser desativados sem apagar o histórico. O vínculo
de uma carteira com a conta do jogador é definido no cadastro e fica imutável.

As tabelas `shop_products`, `shop_wallets` e `shop_movements` ficam no D1.
O lançamento e a alteração do saldo ocorrem no mesmo `batch()` transacional.
`requestId` identifica uma tentativa e permite reenvio sem lançar duas vezes;
`fingerprint` impede reutilizar a mesma chave com conteúdo diferente. As colunas
de revisão evitam sobrescrever edições de outra sessão. O banco também impede
estoque e saldo negativos. Correções de saldo devem gerar uma nova movimentação,
preservando a auditoria; nunca edite o saldo diretamente.

No primeiro lançamento do sistema, o saldo antigo de
`subscription.eventCredits` vira uma abertura no extrato. Depois disso, a carteira
é a origem do saldo e o campo das configurações fica somente para consulta.
O consumo continua manual: não foi criado bloqueio automático de torneios.

No modelo de partida, `a` e `b` identificam os participantes. Em `result`,
`a` ou `b` indica o vencedor; `draw` indica empate; `double`, derrota dupla;
`bye`, avanço sem adversário; e uma string vazia indica resultado pendente.
No corte, `void` identifica uma mesa sem participantes. A revisão (`revision`)
é o número da versão salva, usado para evitar que uma sessão sobrescreva outra.

O ranking mensal acumula pontos; ele não calcula um rating Elo. Não remova a
separação por loja, mês e jogo ao modificar as consultas. Antes de corrigir um
caso, reproduza-o em um teste apropriado, ajuste a origem em `lib/` quando for
uma regra compartilhada e execute os comandos abaixo. Não edite bibliotecas
de terceiros nem as cópias geradas para resolver um problema de regra.

```sh
npm run format
npm run format:check
npm test
npm run build
```

A formatação usa duas posições de indentação e largura preferencial de 90
caracteres. URLs, mensagens ou trechos indivisíveis podem ultrapassar esse valor.
As consultas SQL são divididas em várias linhas, sem mudar sua estrutura.

Os testes são JavaScript portável, com `node:test` e banco SQLite em memória.
Cobrem ranking, pareamentos, Top Cut, autenticação, isolamento por loja,
permissões, inscrições, confirmação de presença, fidelidade e conflitos de revisão.
Nenhum teste precisa de dados ou credenciais de produção.

## TypeScript preservado

O schema Drizzle, os tipos do ambiente e os adaptadores de hospedagem continuam
em TypeScript. Eles fazem parte da integração existente com Vinext e Cloudflare.
As rotas, os serviços do produto e a interface não exigem escrever TypeScript.
