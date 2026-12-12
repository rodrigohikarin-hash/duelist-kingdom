$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$workspace = Split-Path $projectRoot -Parent
$source = Join-Path $workspace 'duel-arena'
$bundle = Join-Path $projectRoot 'build/Avalon Tournament Store Manager'
New-Item -ItemType Directory -Force -Path $bundle, (Join-Path $bundle 'core'), (Join-Path $bundle 'migrations'), (Join-Path $bundle 'runtime') | Out-Null
# O build copia as regras do projeto web, sem modificar a publicação online.
$modules = @('league-service.js','shop-service.js','events-service.js','ranking-service.js','ranking.mjs','swiss-core.mjs','top-cut.mjs','monthly-titles.mjs','store-access.js')
if (Test-Path (Join-Path $source 'lib/ranking.mjs')) {
  foreach ($module in $modules) { Copy-Item -LiteralPath (Join-Path $source "lib/$module") -Destination (Join-Path $projectRoot "core/$module") -Force }
  Copy-Item -LiteralPath (Join-Path $source 'public/standings.js') -Destination (Join-Path $projectRoot 'core/standings.js') -Force
  Get-ChildItem -LiteralPath (Join-Path $source 'drizzle') -Filter '*.sql' | Copy-Item -Destination (Join-Path $projectRoot 'migrations') -Force
}
# Regras específicas do aplicativo são sobrepostas sem alterar o site.
Get-ChildItem -LiteralPath (Join-Path $projectRoot 'overrides') -File | Copy-Item -Destination (Join-Path $projectRoot 'core') -Force
Get-ChildItem -LiteralPath (Join-Path $projectRoot 'core') -File | Copy-Item -Destination (Join-Path $bundle 'core') -Force
Get-ChildItem -LiteralPath (Join-Path $projectRoot 'migrations') -File | Copy-Item -Destination (Join-Path $bundle 'migrations') -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'product-catalog.mjs') -Destination $bundle -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'cloud-snapshot.mjs'), (Join-Path $projectRoot 'cloud-client.mjs') -Destination $bundle -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'CONEXAO-WEBSITE.txt') -Destination $bundle -Force
New-Item -ItemType Directory -Force -Path (Join-Path $bundle 'data') | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'data/product-catalog.json') -Destination (Join-Path $bundle 'data') -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'CATALOGO-PRODUTOS.txt') -Destination $bundle -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'backend.mjs'), (Join-Path $projectRoot 'tdf-import.mjs'), (Join-Path $projectRoot 'tom-import.mjs'), (Join-Path $projectRoot 'allocation.mjs'), (Join-Path $projectRoot 'desktop-ranking.mjs'), (Join-Path $projectRoot 'prize-plan.mjs'), (Join-Path $projectRoot 'package.json') -Destination $bundle -Force
Copy-Item -LiteralPath (Get-Command node).Source -Destination (Join-Path $bundle 'runtime/node.exe') -Force
New-Item -ItemType Directory -Force -Path (Join-Path $bundle 'assets') | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'avalon.ico') -Destination $bundle -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'assets/avalon.png') -Destination (Join-Path $bundle 'assets/avalon.png') -Force
New-Item -ItemType Directory -Force -Path (Join-Path $bundle 'assets/games') | Out-Null
Get-ChildItem -LiteralPath (Join-Path $projectRoot 'assets/games') -Filter '*.png' -File | Copy-Item -Destination (Join-Path $bundle 'assets/games') -Force
# Remove apenas os três arquivos antigos conhecidos, sem varrer dados do usuário.
foreach ($relative in @('assets/games/PROMPTS-2.10.txt','assets/games/PROMPT-RIFTBOUND-2.11.txt','examples/torneio-completo.tdf','licensing.mjs','license-public-key.pem','LICENCAS-TRIAL.txt')) {
  $obsolete = [IO.Path]::GetFullPath((Join-Path $bundle $relative))
  if (-not $obsolete.StartsWith([IO.Path]::GetFullPath($bundle) + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Destino inválido para limpeza do build.' }
  if (Test-Path -LiteralPath $obsolete -PathType Leaf) { Remove-Item -LiteralPath $obsolete }
}
foreach ($document in @('NODE-LICENSE.txt','LEIA-ME.txt','TDF-XML.txt','NOVOS-JOGOS.txt')) {
  if (Test-Path (Join-Path $projectRoot $document)) { Copy-Item -LiteralPath (Join-Path $projectRoot $document) -Destination $bundle -Force }
}
$compiler = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$webSdk = Join-Path $projectRoot 'vendor/webview2/sdk'
$webRefs = @("/reference:$webSdk/lib/net462/Microsoft.Web.WebView2.Core.dll", "/reference:$webSdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll")
Copy-Item -LiteralPath (Join-Path $webSdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'), (Join-Path $webSdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'), (Join-Path $webSdk 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $bundle -Force
Copy-Item -LiteralPath (Join-Path $webSdk 'LICENSE.txt') -Destination (Join-Path $bundle 'WEBVIEW2-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $webSdk 'NOTICE.txt') -Destination (Join-Path $bundle 'WEBVIEW2-NOTICE.txt') -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'AREA-JOGADOR-ONLINE.txt') -Destination $bundle -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'GEMINI-APARENCIA.txt') -Destination $bundle -Force
& $compiler @webRefs /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:"$bundle/avalon.ico" /out:"$bundle/Avalon Tournament Store Manager.exe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll /reference:System.Core.dll /reference:System.Security.dll /reference:System.Net.Http.dll (Join-Path $projectRoot 'Program.cs') (Join-Path $projectRoot 'BackendClient.cs') (Join-Path $projectRoot 'EditDialog.cs') (Join-Path $projectRoot 'MainForm.cs') (Join-Path $projectRoot 'GameSelection.cs') (Join-Path $projectRoot 'GameEmblems.cs') (Join-Path $projectRoot 'ModernControls.cs') (Join-Path $projectRoot 'TdfXml.cs') (Join-Path $projectRoot 'AllocationPanel.cs') (Join-Path $projectRoot 'SocialImages.cs') (Join-Path $projectRoot 'ProductCatalogForm.cs') (Join-Path $projectRoot 'RemoteApiClient.cs') (Join-Path $projectRoot 'OnlineAccountForm.cs') (Join-Path $projectRoot 'VersionInfo.cs') (Join-Path $projectRoot 'PlayerProfileForm.cs') (Join-Path $projectRoot 'MatchHistoryForm.cs') (Join-Path $projectRoot 'ConnectedPlayerForm.cs') (Join-Path $projectRoot 'AppearanceTheme.cs') (Join-Path $projectRoot 'GeminiThemeClient.cs') (Join-Path $projectRoot 'GeminiAppearanceForm.cs') /reference:System.Xml.dll
if ($LASTEXITCODE -ne 0) { throw 'Falha na compilação da interface nativa.' }
Write-Output $bundle

# O exemplo é necessário apenas ao autoteste, fora do pacote distribuído.
New-Item -ItemType Directory -Force -Path (Join-Path $projectRoot 'qa') | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'examples/torneio-completo.tdf') -Destination (Join-Path $projectRoot 'qa/torneio-completo.tdf') -Force
