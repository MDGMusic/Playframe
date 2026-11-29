$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$cache=Join-Path $env:APPDATA 'com.consoledeck.frontend\artwork'
New-Item -ItemType Directory -Force -Path $cache | Out-Null
$shell=New-Object -ComObject WScript.Shell
$folders=@((Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),(Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'))
$seen=@{}
$apps=@(foreach($folder in $folders){foreach($file in Get-ChildItem -LiteralPath $folder -Recurse -Filter '*.lnk'){
 if($file.BaseName -notmatch '^(Steam|Epic Games Launcher|Blender.*|Discord|Spotify|Microsoft Edge|Roblox Player|Roblox Studio|Riot Client)$'){continue}
 if($seen.ContainsKey($file.BaseName)){continue};$seen[$file.BaseName]=$true
 $shortcut=$shell.CreateShortcut($file.FullName)
 if(-not(Test-Path -LiteralPath $shortcut.TargetPath)){continue}
 $iconPath=Join-Path $cache ($file.BaseName.Replace(' ','-')+'-icon.png')
 try{$icon=[System.Drawing.Icon]::ExtractAssociatedIcon($shortcut.TargetPath);$bitmap=$icon.ToBitmap();$bitmap.Save($iconPath,[System.Drawing.Imaging.ImageFormat]::Png);$bitmap.Dispose();$icon.Dispose()}catch{$iconPath=''}
 @{name=$file.BaseName;target=$file.FullName;icon=$iconPath}
}})
$apps | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $cache 'connected-apps.json') -Encoding utf8
Write-Output "$($apps.Count) installed applications connected."
