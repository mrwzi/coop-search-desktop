param(
  [Parameter(Mandatory)]
  [ValidateSet("windows-x64", "windows-arm64", "linux-x64", "linux-arm64", "macos-x64", "macos-arm64")]
  [string]$Target
)
$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$runtimeVersion = "1.4.4"
$runtimes = @{
  "windows-x64"   = "windows-x64-baseline 0f20ce6674d4f2dbcc8c5d59fdf99f7ba45f8c3b367e0f5781cbfa30a1c78d99"
  "windows-arm64" = "windows-aarch64 2d57a0eec0cb44d95c918c3f9734f60455a1306ae5085d76fc68f44e3ee30d09"
  "linux-x64"     = "linux-x64-baseline e0446eb55995772eb9894bebae9a6be368d985a8b9271ee124486f9946eedd76"
  "linux-arm64"   = "linux-aarch64 baa6bb36f51d6e58561e02bbea825038a9df454f673d6d776e8bbf86f8c7850e"
  "macos-x64"     = "darwin-x64-baseline d4a155adfbfd09155eb3ba05c9e3a544f39297d7a68616d3c7759f67ab5c47dc"
  "macos-arm64"   = "darwin-aarch64 c240d7f0ccb90c263a849fcdb09b7ee62630d921348ed6aafda86b9d577bc510"
}
$asset, $hash = $runtimes[$Target] -split " "
$dist = New-Item -ItemType Directory -Force -Path (Join-Path $root "dist")
$stage = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("coop-build-" + [guid]::NewGuid()))
$bundle = Join-Path $stage "Co-op Search"
$app = New-Item -ItemType Directory -Path (Join-Path $bundle "App") -Force
$runtime = New-Item -ItemType Directory -Path (Join-Path $app "runtime")
$download = Join-Path $stage "runtime.zip"
Invoke-WebRequest "https://github.com/oven-sh/bun/releases/download/bun-v$runtimeVersion/bun-$asset.zip" -OutFile $download
if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ine $hash) {
  throw "Bun runtime checksum mismatch."
}
Expand-Archive -LiteralPath $download -DestinationPath (Join-Path $stage "runtime")
$binary = if ($Target.StartsWith("windows-")) { "bun.exe" } else { "bun" }
Copy-Item -LiteralPath (Join-Path $stage "runtime/bun-$asset/$binary") -Destination $runtime
$bun = Join-Path $runtime $binary
if ($binary -eq "bun") { chmod +x $bun }
Invoke-WebRequest "https://raw.githubusercontent.com/oven-sh/bun/bun-v$runtimeVersion/LICENSE.md" -OutFile (Join-Path $runtime "LICENSE.md")

$archive = Join-Path $stage "source.tar"
git -C $root archive --format=tar --output=$archive HEAD -- README.md LICENSE THIRD_PARTY_LICENSE.txt start-local.ts start-windows.cmd start-macos-linux.sh install-linux.sh local_app .agents/skills/linkedin-search/cli .agents/skills/freehire-search/cli
tar -xf $archive -C $app
$skills = New-Item -ItemType Directory -Path (Join-Path $app "engine") 
Move-Item -LiteralPath (Join-Path $app ".agents/skills") -Destination $skills
Remove-Item -LiteralPath (Join-Path $app ".agents")
Push-Location (Join-Path $app "local_app")
try {
  & $bun install --frozen-lockfile --cache-dir (Join-Path $stage "bun-cache")
  & $bun test
  $version = (Get-Content -Raw package.json | ConvertFrom-Json).version
  Get-ChildItem -File -Filter "*.test.ts" | Remove-Item
} finally {
  Pop-Location
}
if ($env:GITHUB_REF_TYPE -eq "tag" -and $env:GITHUB_REF_NAME -ne "v$version") { throw "Tag and application version differ." }
Move-Item -LiteralPath (Join-Path $app "README.md") -Destination $bundle
if ($binary -eq "bun.exe") {
  Move-Item -LiteralPath (Join-Path $app "start-windows.cmd") -Destination (Join-Path $bundle "Start Co-op Search.cmd")
} else {
  Copy-Item -LiteralPath (Join-Path $app "start-macos-linux.sh") -Destination (Join-Path $bundle "Start Co-op Search.sh")
}
$zip = Join-Path $dist "coop-search-desktop-v$version-$Target.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($bundle, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
$extracted = Join-Path $stage "extracted with spaces"
Expand-Archive -LiteralPath $zip -DestinationPath $extracted
& $bun run (Join-Path $PSScriptRoot "desktop-download-smoke.ts") (Join-Path $extracted "Co-op Search") $version
Write-Output "Verified $zip"
