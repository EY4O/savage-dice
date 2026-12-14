# Puts two shortcuts on your desktop:
#   "Savage Dice"          starts the bot in a window (runs "Start Savage Dice.cmd")
#   "Savage Dice Manager"  opens the control panel with Start, Stop and Restart buttons
# Run it again any time; it just replaces the shortcuts.
$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell

$shortcuts = @(
  @{ File = 'Start Savage Dice.cmd'; Name = 'Savage Dice'; About = 'Start the Savage Dice Discord bot'; Icon = 137 },
  @{ File = 'Savage Dice Manager.cmd'; Name = 'Savage Dice Manager'; About = 'Start, stop and watch the Savage Dice bot'; Icon = 21 }
)

foreach ($s in $shortcuts) {
  $target = Join-Path $root $s.File
  if (-not (Test-Path $target)) { Write-Output "Can't find $($s.File)"; continue }
  $link = Join-Path $desktop "$($s.Name).lnk"
  $sc = $shell.CreateShortcut($link)
  $sc.TargetPath = $target
  $sc.WorkingDirectory = $root
  $sc.Description = $s.About
  $sc.IconLocation = "$env:SystemRoot\System32\shell32.dll,$($s.Icon)"
  if ($s.Name -eq 'Savage Dice Manager') { $sc.WindowStyle = 7 } # start minimized: the panel opens in your browser
  $sc.Save()
  Write-Output "Shortcut made ($($s.Name)): $(Test-Path $link)"
}
