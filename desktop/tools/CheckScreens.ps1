$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
if (-not ('Daymark.Screens' -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
namespace Daymark {
    public static class Screens {
       [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
       struct DisplayDevice {
           public int cb;
           [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Name;
           [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Description;
           public int Flags;
           [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Id;
           [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Key;
       }
       [DllImport("user32.dll",CharSet=CharSet.Unicode)]
       static extern bool EnumDisplayDevices(string source,uint index,ref DisplayDevice result,uint flags);
       public static string Id(string screen){
           var info=new DisplayDevice();
           info.cb=Marshal.SizeOf(typeof(DisplayDevice));
           if(!EnumDisplayDevices(screen,0,ref info,1))return "";
           return info.Id.Replace('\\','/');
       }
    }
}
"@
}
$engine = Get-Process -Name 'wallpaper32','wallpaper64' -ErrorAction SilentlyContinue | Where-Object {$_.SessionId -eq (Get-Process -Id $PID).SessionId} | Select-Object -First 1
if(!$engine){throw 'Start Wallpaper Engine before checking the display layout.'}
$path = Join-Path (Split-Path -Parent $engine.Path) 'config.json'
$settings = (Get-Content -LiteralPath $path -Raw | ConvertFrom-Json -AsHashtable)[$env:USERNAME].general
foreach($monitor in [System.Windows.Forms.Screen]::AllScreens){
  $display = [Daymark.Screens]::Id($monitor.DeviceName)
  $found = @($settings.user.monitormap.GetEnumerator() | Where-Object {$_.Key -eq $display -or ($_.Key.Split('#')[1] -eq $display.Split('#')[1] -and $_.Key.Split('#')[2] -eq $display.Split('#')[2])} | Sort-Object -Property {$_.Value.timestamp} -Descending)
  $best = $found | Select-Object -First 1
  [PSCustomObject]@{
    Windows=$monitor.DeviceName
    Primary=$monitor.Primary
    Left=$monitor.Bounds.Left
    Top=$monitor.Bounds.Top
    Width=$monitor.Bounds.Width
    Height=$monitor.Bounds.Height
    Independent=($settings.wallpaperconfig.layout -eq 0)
    Engine=$best.Value.location
    X=$best.Value.absx
    Y=$best.Value.absy
    Matches=$found.Count
  }
}
