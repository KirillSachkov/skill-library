# Installs or updates the skl command on Windows. Repeating it is safe: skills, projects and the library are not touched.
#   irm https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.ps1 | iex
# Remove everything again: skl uninstall
$ErrorActionPreference = 'Stop'
$package = if ($env:SKL_PACKAGE) { $env:SKL_PACKAGE } else { 'https://github.com/KirillSachkov/skill-library/releases/latest/download/skill-library.tgz' }

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git is needed: https://git-scm.com' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20 or newer is needed: https://nodejs.org' }
if ([int]((node --version) -replace '^v(\d+).*', '$1') -lt 20) { throw "Node.js 20 or newer is needed, this one is $(node --version): https://nodejs.org" }

npm.cmd install -g --no-audit --no-fund --loglevel=error $package
if ($LASTEXITCODE) { throw 'npm could not install the program, see the lines above' }

$folder = (npm.cmd prefix -g).Trim()
Write-Host "`nskl $(& (Join-Path $folder 'skl.cmd') version) is installed in $folder"
if (($env:PATH -split ';') -notcontains $folder) { Write-Host "Add this folder to PATH, then open a new terminal: $folder" }
Write-Host 'Next: skl init creates your library, skl doctor checks the one you have.'
