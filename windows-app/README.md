# Avalon Windows 2.24.0

O código-fonte atual está em [`src/`](src/). O ZIP 2.19.0 permanece neste diretório como versão anterior. O código do site fica na raiz do repositório.

## Verificar e compilar

No Windows x64, instale Node.js 24 e .NET Framework 4.8. O aplicativo utiliza Microsoft Edge WebView2 Runtime.

```powershell
cd windows-app/src
npm test
npm run build
```

O build gera `build/Avalon Tournament Store Manager/`. Estão incluídos os componentes do SDK WebView2 necessários ao build x64 e suas licenças; ferramentas opcionais e o arquivo duplicado do SDK foram omitidos. As regras de torneio necessárias já acompanham `core/`.

O script `package.ps1` original contém o diretório de entrega da máquina de desenvolvimento; ajuste `$deliverables` antes de gerar instaladores em outra máquina. O Node.js é copiado da instalação local durante o build.

## Recursos

Gerenciamento local de lojas, jogadores e torneios, oito jogos, histórico de confrontos, fotos e capas, estoque/créditos, sincronização e acesso à área online do jogador, além de aparência assistida pelo Gemini. Consulte os arquivos de orientação em `src/`. A conta remota do programa e o novo login Avalon do site são fluxos distintos; a troca de autenticação do site não atualiza automaticamente o executável.

Instaladores, dados reais, bancos SQLite, credenciais e perfis de navegador não foram incluídos neste envio. A versão instalada do programa permanece 2.24.0.
