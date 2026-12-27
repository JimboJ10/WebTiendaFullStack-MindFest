param(
    [Parameter(Mandatory=$true)][string]$Config,
    [ValidateSet('create','verify','restore-test','check-latest','inspect-latest')][string]$Mode='create',
    [string]$File
)
$ErrorActionPreference = 'Stop'
$settings = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
$previous = @{}
foreach ($name in 'BACKUP_EXTERNAL_DIR','BACKUP_PRUNE','BACKUP_STATUS_FILE') {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name)
}
$previous['BACKUP_INSPECT'] = $env:BACKUP_INSPECT
$previous['BACKUP_MAIL_FILE'] = $env:BACKUP_MAIL_FILE
foreach ($name in 'BACKUP_DIR','BACKUP_KEY_FILE','BACKUP_RETRY','SECURITY_LOG_FILE','SECURITY_LOG_MAX_BYTES','SECURITY_LOG_KEEP','PGHOST','PGPORT','PGDATABASE','PGUSER','BACKUP_ROLE','PGCONNECT_TIMEOUT') {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name)
}
$log = Join-Path $settings.directory 'backup.log'
$previousPassword = $env:PGPASSWORD
$previousPath = $env:Path
try {
    $env:BACKUP_DIR = $settings.directory
    $env:BACKUP_STATUS_FILE = $settings.statusFile
    $env:BACKUP_EXTERNAL_DIR = $settings.externalDirectory
    $env:BACKUP_PRUNE = '0'
    if ($settings.prune -is [bool] -and $settings.prune) { $env:BACKUP_PRUNE = '1' }
    if ($settings.mailFile) { $env:BACKUP_MAIL_FILE = $settings.mailFile }
    $env:BACKUP_KEY_FILE = $settings.key
    $env:SECURITY_LOG_FILE = $settings.securityLog
    $env:SECURITY_LOG_MAX_BYTES = $settings.logMaxBytes
    $env:SECURITY_LOG_KEEP = $settings.logKeep
    if ($Mode -eq 'create') {
        $env:BACKUP_RETRY = '1'
        if ($settings.inspectOnCreate -eq $true) { $env:BACKUP_INSPECT = '1' }
    }
    if ($Mode -in @('create','restore-test','inspect-latest') -and $settings.postgresBin) {
        $env:Path = "$($settings.postgresBin);$env:Path"
    }
    if ($Mode -in @('create','restore-test')) {
        $env:PGHOST = '127.0.0.1'
        $env:PGPORT = $settings.port
        $env:PGDATABASE = $settings.database
        $env:PGUSER = $settings.user
        $env:BACKUP_ROLE = $settings.role
        $env:PGCONNECT_TIMEOUT = '10'
        $env:PGPASSWORD = (Get-Content -LiteralPath $settings.passwordFile -Raw).Trim()
    } else {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
    & $settings.node (Join-Path $PSScriptRoot 'backup.js') $Mode $File |
        ForEach-Object {
            Add-Content -LiteralPath $log -Value $_
            Write-Output $_
        }
    if ($LASTEXITCODE) { throw 'No se completó la operación del respaldo.' }
} catch {
    if (Test-Path -LiteralPath $settings.directory -PathType Container) {
        Add-Content -LiteralPath $log -Value ("{0:o} backup_failed {1}" -f (Get-Date),$Mode)
    }
    throw
} finally {
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
    $env:Path = $previousPath
    $env:PGPASSWORD = $previousPassword
}
