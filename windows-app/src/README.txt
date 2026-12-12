AVALON WINDOWS NATIVO — CÓDIGO-FONTE

Interface: C# / Windows Forms / .NET Framework 4.8, compilada com csc.exe.
Regras e persistência: JavaScript ES Modules / Node.js 24 / SQLite local.
Não utiliza Electron, navegador, WebView ou servidor HTTP.

Arquivos principais:
Program.cs: ponto de entrada, instância única e teste nativo.
MainForm.cs: telas, seleção de loja/jogo e comandos do organizador.
GameSelection.cs: tela inicial com os cinco jogos e as imagens do site.
EditDialog.cs: formulários nativos reutilizáveis.
BackendClient.cs: canal JSON serializado via stdin/stdout do processo local.
backend.mjs: roteamento de comandos, migrações, SQLite e backup completo.
core/: regras compartilhadas copiadas do sistema web.
migrations/: três migrações SQL versionadas da base existente.
tests/: testes funcionais e fixture isolada de verificação visual.

BUILD
Com Node.js 24.22.1 ou superior instalado, execute npm run build no Windows.
Não precisa executar npm install: o backend usa apenas módulos do Node.js.
O compilador fica em Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe.
O pacote executável será criado em build/Avalon Tournament Store Manager.
Execute npm test depois do build para validar a camada local.

Se a pasta irmã duel-arena existir, o build atualiza core/ e migrations/ a
partir dela. Fora desse workspace, usa as cópias incluídas neste código-fonte.
Mantenha assets/avalon.png e avalon.ico. prepare-assets.cjs é apenas um
utilitário de ilustração do workspace e não é necessário para compilar.

Para conferir as telas com banco de teste:
node tests/seed-qa.mjs
"build/Avalon Tournament Store Manager/Avalon Tournament Store Manager.exe" --self-test "caminho absoluto da pasta qa"

O instalador e desinstalador também são nativos: Setup.cs e Uninstall.cs.
Execute package.ps1 para gerar o ZIP portátil e o instalador com o pacote
embutido. O instalador é por usuário e não solicita privilégios de administrador.
A remoção preserva o banco no LocalAppData.

SEGURANÇA E MANUTENÇÃO
Não adicione um endpoint HTTP público ao backend local.
Não use dados enviados pela interface como identidade de uma conta remota.
Mantenha a serialização de comandos para não sobrepor transações SQLite.
Movimentações comerciais devem preservar requestId, saldo não negativo e
atualização atômica de saldo/extrato. Não remova a validação de torneios.

Esta edição tem identidade local única vinculada à sessão Windows; não é
um sistema de autenticação multiusuário. Não há sincronização automática
com o site. A importação JSON traz apenas torneios; o backup SQLite é completo.

Origem das regras: projeto web, commit 1dc1efcd1c21e55952c59deb9a71995202edb340.
