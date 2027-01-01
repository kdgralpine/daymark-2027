# Source only. Excludes builds, runtime folders and all personal state.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$folder=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$name='Daymark Desktop'
$output=Join-Path (Split-Path -Parent $folder) 'output'
[IO.Directory]::CreateDirectory($output) | Out-Null
$target=Join-Path $output 'Daymark-Desktop.zip'
$sourceFiles=@(
  'README.md','Artwork.md','.gitignore',
  'wallpaper/index.html','wallpaper/lake.js','wallpaper/lake.css','wallpaper/planner.js',
  'wallpaper/project.json','wallpaper/preview.png','wallpaper/session.js','wallpaper/icons.js',
  'wallpaper/assets/day.png','wallpaper/assets/night.png','wallpaper/assets/lucide-license.txt',
  'wallpaper/assets/newsreader.woff2','wallpaper/assets/newsreader-license.txt',
  'wallpaper/assets/dm-sans.woff2','wallpaper/assets/dm-sans-license.txt',
  'companion/Cloud.cs','companion/Program.cs','companion/Bridge.cs','companion/DisplayChoice.cs',
  'companion/DaymarkLink.csproj','companion/daymark.ico',
  'tests/live.mjs','tests/wallpaper.mjs','tests/thumbnail.mjs',
  'tools/MakeIcons.cjs','tools/InstallWallpaper.ps1','tools/CheckScreens.ps1',
  'tools/PrepareProfile.ps1','tools/ExportSource.ps1'
)
$blank=[IO.File]::ReadAllText((Join-Path $folder 'wallpaper/session.js')).Trim()
if($blank -ne '// The Windows tray app creates a short-lived local connection here in its own runtime copy.'){throw 'Only the placeholder can be packaged.'}
$temp=Join-Path $output ('daymark-desktop-'+[guid]::NewGuid().ToString('N')+'.zip')
$zip=[IO.Compression.ZipFile]::Open($temp,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach($relative in $sourceFiles){
    $source=(Get-Item -LiteralPath (Join-Path $folder $relative))
    if(!$source.FullName.StartsWith($folder+[IO.Path]::DirectorySeparatorChar) -or $source.LinkType){throw 'Source path invalid'}
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$source.FullName,"$name/$relative",[IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
} finally { $zip.Dispose() }
$zip=[IO.Compression.ZipFile]::OpenRead($temp)
try{
  if($zip.Entries.Count -ne $sourceFiles.Count){throw "Missing files"}
  foreach($entry in $zip.Entries){
    if($entry.Length -eq 0 -or $entry.FullName.Substring($name.Length+1) -notin $sourceFiles){throw "Unexpected archive entry"}
    $stream=$entry.Open()
    try{$stream.CopyTo([IO.Stream]::Null)}finally{$stream.Dispose()}
  }
}finally{$zip.Dispose()}
[IO.File]::Copy($temp,$target,$true)
Remove-Item -LiteralPath $temp
"Build verified with $($sourceFiles.Count) files in Daymark-Desktop.zip"
