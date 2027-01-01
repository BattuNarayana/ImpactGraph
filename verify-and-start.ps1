# Run from the repository root. No keys are written or displayed.
$ErrorActionPreference = 'Stop'
if (!(Test-Path .\start-impactgraph.ps1)) { throw 'Use the ImpactGraph repository root.' }
$envFile = 'frontend\impactgraph-ui\.env.local'
$matchesKey = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY\s*=' })
if ($matchesKey.Count -ne 1) { throw 'Expected one Clerk publishable key in .env.local.' }
$key = ($matchesKey[0] -split '=',2)[1].Trim().Trim('"').Trim("'")
if ($key -notmatch '^pk_(test|live)_([A-Za-z0-9_-]+={0,2})$') { throw 'Check the publishable key format.' }
$encoded = $Matches[2].Replace('-','+').Replace('_','/')
$encoded = $encoded.PadRight([int]([Math]::Ceiling($encoded.Length / 4.0)*4),'=')
$domain = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)).TrimEnd('$')
if ($domain -notmatch '^[a-zA-Z0-9.-]+$') { throw 'Invalid Clerk domain.' }
$env:CLERK_ISSUER = "https://$domain"
$env:IMPACTGRAPH_ORIGIN = 'http://localhost:3000'
$env:IMPACTGRAPH_BACKEND = 'http://localhost:8080'
Write-Host "Expected Clerk issuer: $env:CLERK_ISSUER"
& .\start-impactgraph.ps1
