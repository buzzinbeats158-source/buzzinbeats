& "$env:windir\System32\sfc.exe" /scanfile=C:\Windows\System32\windows.applicationmodel.datatransfer.dll 2>&1 | Out-File 'C:\GitHub\buzzinbeats\.clipboard-repair\target-sfc.txt' -Encoding utf8
$LASTEXITCODE | Set-Content 'C:\GitHub\buzzinbeats\.clipboard-repair\target-result.txt'
