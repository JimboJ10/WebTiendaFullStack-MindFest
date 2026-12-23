param(
    [Parameter(Mandatory=$true)][string]$Config,
    [switch]$Install
)
$ErrorActionPreference = 'Stop'
$name = 'MindFest-Verificar-Respaldo'
$configFile = Get-Item -LiteralPath $Config
if ($configFile.PSIsContainer -or $configFile.PSProvider.Name -ne 'FileSystem') {
    throw 'Se requiere un archivo de configuracion local.'
}
$script = Join-Path $PSScriptRoot 'backup-local.ps1'
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -Config "{1}" -Mode check-latest' -f $script, $configFile.FullName
$action = New-ScheduledTaskAction -Execute $shell -Argument $arguments
$trigger = New-ScheduledTaskTrigger -Daily -At ([DateTime]::Today.AddHours(4))
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$task = New-ScheduledTask -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Verifica la antiguedad e integridad del ultimo respaldo de MindFest.'
if (-not $Install) { return $task }

# No reemplazar ninguna tarea existente, incluida la que crea los respaldos.
if (Get-ScheduledTask -TaskPath '\' | Where-Object TaskName -eq $name) {
    throw "Ya existe $name. Revisa su configuracion en el Programador de tareas."
}
Register-ScheduledTask -TaskName $name -TaskPath '\' -InputObject $task
