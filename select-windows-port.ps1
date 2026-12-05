param([Parameter(Mandatory = $true)][string]$ExpectedVersion)

$ErrorActionPreference = "SilentlyContinue"

foreach ($port in 3211..3225) {
  try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 1
    if ($health.mode -eq "local" -and $health.version -eq $ExpectedVersion) {
      Start-Process "http://127.0.0.1:$port"
      Write-Output $port
      exit 0
    }
  } catch {}

  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    $listener.Start()
    $listener.Stop()
    Write-Output $port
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
  Write-Output $port
  exit 0
} catch {
  if ($listener) { $listener.Stop() }
  [Console]::Error.WriteLine("Windows could not reserve a free localhost port: $($_.Exception.Message)")
  exit 1
}
