$repairFolder = Split-Path -Parent $MyInvocation.MyCommand.Path
try {
    'Repairing Windows component store' | Set-Content (Join-Path $repairFolder 'status.txt')
    & "$env:windir\System32\DISM.exe" /Online /Cleanup-Image /RestoreHealth 2>&1 | Out-File (Join-Path $repairFolder 'dism.txt') -Encoding utf8
    $dismExit = $LASTEXITCODE
    'Checking and repairing protected system files' | Set-Content (Join-Path $repairFolder 'status.txt')
    & "$env:windir\System32\sfc.exe" /scannow 2>&1 | Out-File (Join-Path $repairFolder 'sfc.txt') -Encoding utf8
    $sfcExit = $LASTEXITCODE
    @{ DISMExitCode = $dismExit; SFCExitCode = $sfcExit; FileSize = (Get-Item "$env:windir\System32\windows.applicationmodel.datatransfer.dll").Length } | ConvertTo-Json | Set-Content (Join-Path $repairFolder 'result.json')
    'Finished' | Set-Content (Join-Path $repairFolder 'status.txt')
} catch { $_ | Out-String | Set-Content (Join-Path $repairFolder 'error.txt') }
