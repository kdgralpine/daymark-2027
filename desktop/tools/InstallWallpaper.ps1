# Copy only the artwork and frontend. Never replace the running link's session.
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../wallpaper')).Path
$target = Join-Path $env:LOCALAPPDATA 'Daymark\Source\Desktop\Wallpaper'
[IO.Directory]::CreateDirectory($target) | Out-Null
[IO.Directory]::CreateDirectory((Join-Path $target 'assets')) | Out-Null
foreach ($file in 'icons.js','index.html','lake.css','lake.js','planner.js','project.json','preview.png') {
    $path = Join-Path $source $file
    if(Test-Path -LiteralPath $path -PathType Leaf) {
        Copy-Item -LiteralPath $path -Destination $target -Force
    }
}
Get-ChildItem -LiteralPath (Join-Path $source 'assets') -File | Copy-Item -Destination (Join-Path $target 'assets') -Force
'Wallpaper files copied'
