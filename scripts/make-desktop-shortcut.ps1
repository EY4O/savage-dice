# Puts a "Savage Dice" shortcut on your desktop that starts the bot (runs "Start Savage Dice.cmd").
# Run it again any time; it just replaces the shortcut.
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'Start Savage Dice.cmd'
if (-not (Test-Path $target)) { Write-Output "Can't find $target"; exit 1 }

$desktop = [Environment]::GetFolderPath('Desktop')
$link = Join-Path $desktop 'Savage Dice.lnk'
$shell = New-Object -ComObject WScript.Shell
$sc = $shell.CreateShortcut($link)
$sc.TargetPath = $target
$sc.WorkingDirectory = $root
$sc.Description = 'Start the Savage Dice Discord bot'
$sc.IconLocation = "$env:SystemRoot\System32\shell32.dll,137"
$sc.Save()

Write-Output "Launcher visible from this terminal: $(Test-Path $target)"
Write-Output "Shortcut made: $(Test-Path $link)"
