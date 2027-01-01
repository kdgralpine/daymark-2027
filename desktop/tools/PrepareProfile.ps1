# Run in PowerShell 7. Hosted credentials are entered at a concealed prompt.
[CmdletBinding()]
param([string] $Site = 'http://127.0.0.1:5173')
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Daymark Link requires Windows and PowerShell 7.' }
[uri]$origin = $Site
if (!$origin.IsAbsoluteUri -or $origin.UserInfo -or $origin.Query -or $origin.Fragment -or $origin.AbsolutePath -ne '/') {
  throw 'Use the planner origin without a path, query, user name, or fragment.'
}
$local = $origin.Scheme -eq 'http' -and $origin.Host -eq '127.0.0.1' -and $origin.Port -ge 1024
$hosted = $origin.Scheme -eq 'https' -and $origin.IsDefaultPort -and $origin.Host.EndsWith('.chatgpt.site')
if (!$local -and !$hosted) { throw 'Expected a development server on 127.0.0.1 or your own HTTPS ChatGPT Site.' }
$siteUrl = $origin.GetLeftPart([UriPartial]::Authority)
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Daymark\Source\Desktop'
$profilePath = Join-Path $folder 'identity.dpapi'
$kind = [Security.Cryptography.DataProtectionScope]::CurrentUser
if (Test-Path -LiteralPath $profilePath) {
  $old = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($profilePath), $null, $kind)
  try {
    $existing = [Text.Encoding]::UTF8.GetString($old) | ConvertFrom-Json
    if ($existing.Site -cne $siteUrl) {
      throw 'This installation is paired to a different address. Disconnect it in the old planner and move identity.dpapi to a private backup before switching.'
    }
    $device = $existing.Device
  } finally {
    [Array]::Clear($old, 0, $old.Length)
    $existing = $null
  }
} else {
  $device = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
}
if ($device -cnotmatch '^[0-9a-f]{64}$') { throw 'Invalid installation.' }
$service = ''
if ($hosted) {
  Write-Host "Only use a service credential issued for $siteUrl"
  $service = Read-Host -MaskInput -Prompt 'Site service credential'
  if ($service.Length -lt 12 -or $service.Length -gt 16384 -or $service -match '\s') { throw 'Missing or invalid service credential.' }
}
try {
  $plain = [Text.Encoding]::UTF8.GetBytes((@{ Site=$siteUrl; Service=$service; Device=$device } | ConvertTo-Json -Compress))
  $blob = [Security.Cryptography.ProtectedData]::Protect($plain, $null, $kind)
} finally {
  if ($plain) { [Array]::Clear($plain, 0, $plain.Length) }
  $service = $null
  $device = $null
}
[IO.Directory]::CreateDirectory($folder) | Out-Null
$temp = Join-Path $folder ([IO.Path]::GetRandomFileName())
try {
  [IO.File]::WriteAllBytes($temp, $blob)
  [IO.File]::Move($temp, $profilePath, $true)
} finally {
  if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
}
Write-Host 'Daymark Link profile saved for this Windows user.'
