$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$workspace = Split-Path $projectRoot -Parent
$bundle = Join-Path $projectRoot 'build/Avalon Tournament Store Manager'
$deliverables = 'C:\Users\Hikari\Documents\Codex\2026-12-08\ana\outputs\Avalon-Windows-2.24'
$compiler = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'
New-Item -ItemType Directory -Force -Path $deliverables | Out-Null
if (-not (Test-Path (Join-Path $bundle 'Avalon Tournament Store Manager.exe'))) { throw 'Execute npm run build antes de empacotar.' }
# O manifesto limita a remoção aos arquivos conhecidos do programa.
$manifest = Join-Path $projectRoot 'build/files.txt'
$bundleRoot = [IO.Path]::GetFullPath($bundle).TrimEnd('\') + '\'
$relativeFiles = Get-ChildItem -LiteralPath $bundle -Recurse -File | Where-Object { $_.Name -ne 'Desinstalar Avalon.exe' } | ForEach-Object { $_.FullName.Substring($bundleRoot.Length) }
[IO.File]::WriteAllLines($manifest, $relativeFiles, [Text.Encoding]::UTF8)
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/win32icon:$bundle/avalon.ico" "/out:$bundle/Desinstalar Avalon.exe" /reference:System.Windows.Forms.dll /reference:System.Core.dll "/resource:$manifest,files.txt" (Join-Path $projectRoot 'Uninstall.cs')
if ($LASTEXITCODE -ne 0) { throw 'Falha no desinstalador.' }
$zip = Join-Path $deliverables 'Avalon-Portatil-2.24.0-x64.zip'
Compress-Archive -LiteralPath $bundle -DestinationPath $zip -CompressionLevel Optimal -Force
$installer = Join-Path $deliverables 'Avalon-Instalador-2.24.0-x64.exe'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/win32icon:$bundle/avalon.ico" "/out:$installer" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Core.dll /reference:System.IO.Compression.dll "/resource:$zip,AvalonPayload.zip" (Join-Path $projectRoot 'Setup.cs')
if ($LASTEXITCODE -ne 0) { throw 'Falha no instalador.' }
Copy-Item -LiteralPath (Join-Path $projectRoot 'LEIA-ME.txt') -Destination $deliverables -Force
$sources = @('AppearanceTheme.cs','GeminiThemeClient.cs','GeminiAppearanceForm.cs','GEMINI-APARENCIA.txt','vendor','ConnectedPlayerForm.cs','AREA-JOGADOR-ONLINE.txt','Program.cs','MatchHistoryForm.cs','PlayerProfileForm.cs','RemoteApiClient.cs','OnlineAccountForm.cs','VersionInfo.cs','BackendClient.cs','EditDialog.cs','MainForm.cs','GameSelection.cs','GameEmblems.cs','ModernControls.cs','TdfXml.cs','AllocationPanel.cs','SocialImages.cs','allocation.mjs','desktop-ranking.mjs','prize-plan.mjs','tdf-import.mjs','tom-import.mjs','TDF-XML.txt','NOVOS-JOGOS.txt','examples','Setup.cs','Uninstall.cs','backend.mjs','cloud-snapshot.mjs','cloud-client.mjs','CONEXAO-WEBSITE.txt','ProductCatalogForm.cs','product-catalog.mjs','data','CATALOGO-PRODUTOS.txt','scripts','build.ps1','package.ps1','package.json','README.txt','LEIA-ME.txt','NODE-LICENSE.txt','avalon.ico','assets','core','overrides','migrations','tests') | ForEach-Object { Join-Path $projectRoot $_ }
Compress-Archive -LiteralPath $sources -DestinationPath (Join-Path $deliverables 'Avalon-Codigo-Fonte-2.24.0.zip') -CompressionLevel Optimal -Force
$hashes = Get-ChildItem -LiteralPath $deliverables -File | Where-Object { $_.Extension -in @('.exe','.zip') } | Get-FileHash -Algorithm SHA256 | ForEach-Object { $_.Hash.ToLower() + '  ' + (Split-Path $_.Path -Leaf) }
[IO.File]::WriteAllLines((Join-Path $deliverables 'SHA256.txt'), $hashes, [Text.Encoding]::UTF8)
Write-Output $deliverables
