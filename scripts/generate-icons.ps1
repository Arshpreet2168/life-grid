$ErrorActionPreference = 'Stop'
python (Join-Path $PSScriptRoot 'generate_icons.py')
if ($LASTEXITCODE -ne 0) { throw 'Icon generation failed.' }
