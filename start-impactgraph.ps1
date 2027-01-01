[CmdletBinding()]
param([switch]$ReuseFrontend, [switch]$CheckStartup)

$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot 'backend'
$ui = Join-Path $PSScriptRoot 'frontend\impactgraph-ui'
$api = 'http://localhost:8080/api'
$site = 'http://localhost:3000'

function Test-Listener([int]$Port) {
    return [bool]([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
        Where-Object Port -eq $Port)
}

function Wait-ImpactGraph($Process, $Url, $Label) {
    $deadline = (Get-Date).AddSeconds(120)
    while ((Get-Date) -lt $deadline) {
        if ($Process.HasExited) { throw "$Label exited. Check credentials, existing schema and port conflicts." }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 5
            if ($response.StatusCode -eq 200 -and
                ($Label -eq 'Frontend' -or ($response.Content | ConvertFrom-Json).success)) { return }
        } catch { Start-Sleep -Seconds 1 }
    }
    throw "$Label was not ready at $Url within 120s. Check PostgreSQL and the configured ports."
}

if (Test-Listener 8080) { throw 'Port 8080 is occupied. Check http://localhost:8080/api/health before starting another backend.' }
if (Test-Listener 3000) {
    if (!$ReuseFrontend) { throw 'Port 3000 is occupied. Close your old frontend or use -ReuseFrontend for an existing ImpactGraph dev server.' }
    if ((Invoke-WebRequest -UseBasicParsing $site -TimeoutSec 20).Content -notmatch 'ImpactGraph') {
        throw 'The listener on 3000 does not look like ImpactGraph.'
    }
} else { $ReuseFrontend = $false }
if ($env:NEXT_PUBLIC_API_URL -and $env:NEXT_PUBLIC_API_URL.TrimEnd('/') -ne 'http://localhost:8080') {
    throw 'Clear NEXT_PUBLIC_API_URL or set it to http://localhost:8080 before starting.'
}
if ($env:SPRING_DATASOURCE_URL -or $env:SPRING_DATASOURCE_USERNAME -or $env:SPRING_DATASOURCE_PASSWORD) {
    throw 'Remove SPRING_DATASOURCE_* overrides from this terminal and use DB_URL, DB_USERNAME and DB_PASSWORD.'
}
if (!$env:DB_URL) { $env:DB_URL = 'jdbc:postgresql://localhost:5432/impactgraph' }
if (!$env:DB_USERNAME) { $env:DB_USERNAME = 'postgres' }
if ($env:DB_URL -notmatch '^jdbc:postgresql://(localhost|127\.0\.0\.1)(:\d+)?/[\w.-]+$') {
    throw 'Use a local JDBC PostgreSQL URL with a database name and no credentials or query parameters.'
}
$db = [Uri]$env:DB_URL.Substring(5)
$dbPort = if ($db.Port -gt 0) { $db.Port } else { 5432 }
if (!(Test-Listener $dbPort)) { throw "No PostgreSQL listener on $dbPort. Check Get-Service *postgres* and DB_URL." }
if (Get-Command pg_isready -ErrorAction SilentlyContinue) {
    & pg_isready -h $db.Host -p $dbPort -U $env:DB_USERNAME -d $db.AbsolutePath.TrimStart('/')
    if ($LASTEXITCODE) { throw 'PostgreSQL is not accepting connections.' }
}
$java = (Get-Command java.exe).Source
$node = (Get-Command node.exe).Source
if (!(Test-Path "$ui\node_modules\next\dist\bin\next")) { throw 'Run npm.cmd ci in frontend\impactgraph-ui first.' }
$cache = Join-Path $PSScriptRoot '.git\impactgraph-validation'
if (!(Test-Path "$PSScriptRoot\.git" -PathType Container)) { throw 'Run from a normal Git checkout.' }
$null = New-Item -ItemType Directory -Force -Path $cache
$env:TEMP = $cache
$env:TMP = $cache
$env:MAVEN_USER_HOME = Join-Path $cache 'maven'
$env:JAVA_TOOL_OPTIONS = '-Djava.io.tmpdir="' + $cache + '" -XX:-UsePerfData'
$env:NEXT_TELEMETRY_DISABLED = '1'
$server = $null
$web = $null
$original = $env:DB_PASSWORD
try {
    $env:DB_PASSWORD = $null
    Push-Location $backend
    try {
        & .\mvnw.cmd -ntp "-Dmaven.repo.local=$cache\repository" -DskipTests package
        if ($LASTEXITCODE) { throw 'Backend packaging failed. Check JDK 21+ and Maven connectivity.' }
        $jar = @(Get-ChildItem target\backend-*.jar)
        if ($jar.Count -ne 1) { throw 'Expected one executable backend JAR in backend\target.' }
    } finally { Pop-Location }
    try {
        $env:DB_PASSWORD = $original
        if (!$env:DB_PASSWORD) {
            $secret = Read-Host 'Local PostgreSQL password (hidden)' -AsSecureString
            if (!$secret.Length) { throw 'A PostgreSQL password is required.' }
            $env:DB_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
            $secret.Dispose()
        }
        $server = Start-Process $java -WorkingDirectory $backend -WindowStyle Hidden -PassThru -ArgumentList @(
            '-jar', ('"'+$jar[0].FullName+'"'), '--server.port=8080', '--spring.jpa.hibernate.ddl-auto=validate',
            '--spring.jpa.show-sql=false', '--spring.datasource.hikari.connection-timeout=5000')
    } finally { $env:DB_PASSWORD = $null }
    Wait-ImpactGraph $server "$api/health" 'Backend'
    try {
        $null = Invoke-WebRequest -UseBasicParsing "$api/projects" -TimeoutSec 20
        throw 'Anonymous project access was allowed. Check Spring Security.'
    } catch {
        if ([int]$_.Exception.Response.StatusCode -ne 401) { throw }
    }
    Write-Host "Backend and database ready. $api/health"
    if (!$ReuseFrontend) {
        $web = Start-Process $node -WorkingDirectory $ui -WindowStyle Hidden -PassThru -ArgumentList @(
            'node_modules/next/dist/bin/next','dev','-p','3000')
        Wait-ImpactGraph $web $site 'Frontend'
    }
    if ($CheckStartup) { Write-Host "Startup verification passed."; return }
    Write-Host "Open $site . Keep this terminal open. Press Ctrl+C here to stop launched processes."
    while (!$server.HasExited -and (!$web -or !$web.HasExited)) { Start-Sleep -Seconds 1 }
    throw 'An ImpactGraph process stopped unexpectedly.'
} finally {
    if ($web -and !$web.HasExited) { & taskkill.exe /PID $web.Id /T /F | Out-Null }
    if ($server -and !$server.HasExited) { & taskkill.exe /PID $server.Id /T /F | Out-Null }
    $env:DB_PASSWORD = $original
}
