# Applies a SQL file to the cloud (Neon) database using the connection string of the last psql command typed
# in this computer's PowerShell history, so the address never has to be pasted again or shown on screen.
# Usage: & .\database\cloud\apply_to_neon.ps1 [path\to\file.sql]
param([string]$SqlFile = "$PSScriptRoot\promotion_demo_data.sql")

$historyFile = (Get-PSReadLineOption).HistorySavePath
$line = Get-Content $historyFile | Where-Object { $_ -match 'postgres(ql)?://[^"\s]*neon\.tech' } | Select-Object -Last 1
if (-not $line) { Write-Error "No Neon connection string found in the PowerShell history."; exit 1 }
$url = [regex]::Match($line, 'postgres(ql)?://[^"\s]+').Value

Write-Host "Applying $SqlFile to the Neon database..."
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" $url -v ON_ERROR_STOP=1 -f $SqlFile
