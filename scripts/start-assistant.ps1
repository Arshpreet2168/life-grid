param([string]$WebOrigin = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if ($WebOrigin) {
  $uri = [Uri]$WebOrigin
  if ($uri.Scheme -ne 'https' -or $uri.GetLeftPart([UriPartial]::Authority) -ne $WebOrigin) {
    throw 'Use an exact HTTPS origin, without a path or trailing slash.'
  }
}
if ($WebOrigin) {
  try {
    $existing = Invoke-RestMethod -Uri 'http://127.0.0.1:11435/health' -Headers @{ Origin=$WebOrigin } -TimeoutSec 3
    if ($existing.model -eq 'qwen3.5:4b') { Write-Output 'Life Grid bridge is already running.'; return }
  } catch { }
}
$env:GYM_BRO_ORIGIN = $WebOrigin
$cache = Join-Path $root '.cache'
New-Item -ItemType Directory -Path $cache -Force | Out-Null
$node = (Get-Command node).Source
Start-Process -FilePath $node -ArgumentList 'local-ai/server.mjs' -WorkingDirectory $root -WindowStyle Hidden `
  -RedirectStandardOutput (Join-Path $cache 'assistant-out.log') -RedirectStandardError (Join-Path $cache 'assistant-error.log')
Write-Output 'Life Grid local bridge started. Keep Ollama running.'
