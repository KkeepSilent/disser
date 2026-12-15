$ErrorActionPreference = 'Stop'
node node_modules/eslint/bin/eslint.js .
if ($LASTEXITCODE) { throw 'Lint failed' }
node node_modules/typescript/bin/tsc --noEmit
if ($LASTEXITCODE) { throw 'Type check failed' }
$projectDir = (Get-Location).Path
$listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  $server = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
  $nextProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$($server.ParentProcessId)"
  if ($nextProcess.CommandLine -notlike "*$projectDir\node_modules\next*dev*-p 3000*") { throw 'Unexpected port 3000 owner' }
  taskkill /PID $nextProcess.ProcessId /T /F
}
node node_modules/next/dist/bin/next build
if ($LASTEXITCODE) { throw 'Build failed' }
$nextCli = Join-Path (Get-Location) 'node_modules/next/dist/bin/next'
New-Item -ItemType Directory -Force -Path '.local' | Out-Null
Start-Process -FilePath 'node' -ArgumentList @($nextCli, 'dev', '-p', '3000') -WorkingDirectory $projectDir -WindowStyle Hidden -RedirectStandardOutput '.local/dev-stdout.log' -RedirectStandardError '.local/dev-stderr.log'
for ($attempt = 0; $attempt -lt 40; $attempt++) {
  if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { break }
  Start-Sleep -Milliseconds 250
}
