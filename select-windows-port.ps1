$ErrorActionPreference = "SilentlyContinue"

$appRoot = $PSScriptRoot
$packagePath = Join-Path $appRoot "local_app\package.json"
$version = ""
if (Test-Path $packagePath) {
  try { $version = (Get-Content -Raw $packagePath | ConvertFrom-Json).version } catch {}
}

foreach ($port in 3211..3225) {
  if ($version) {
    try {
      $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 1
      if ($health.version -eq $version -and $health.mode -eq "local") {
        Write-Output "existing:$port"
        exit 0
      }
    } catch {}
  }

  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    $listener.Start()
    $listener.Stop()
    Write-Output "new:$port"
    exit 0
  } catch {
    if ($listener) { $listener.Stop() }
  }
}

$listener = $null
try {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
  $listener.Stop()
  Write-Output "new:$port"
  exit 0
} catch {
  if ($listener) { $listener.Stop() }
  [Console]::Error.WriteLine("Windows could not reserve a free localhost port: $($_.Exception.Message)")
  exit 1
}
