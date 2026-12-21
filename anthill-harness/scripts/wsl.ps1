# Launch scripts/wsl.sh inside WSL from Windows: .\scripts\wsl.ps1 doctor | sync | run <goal> --workdir ~/code/<repo>
$winPath = $PSScriptRoot.Replace('\', '/')
$script = (& wsl.exe wslpath -a $winPath | Out-String).Trim() + '/wsl.sh'
& wsl.exe -- bash $script @args  # wsl.sh re-enters through zsh -i itself
exit $LASTEXITCODE
