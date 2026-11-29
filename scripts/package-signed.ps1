param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[A-Fa-f0-9]{40}$')][string]$CertificateThumbprint,
  [Parameter(Mandatory=$true)][uri]$TimestampUrl
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$signingCert=Get-Item -LiteralPath "Cert:\CurrentUser\My\$CertificateThumbprint"
if(!$signingCert.HasPrivateKey -or $signingCert.NotAfter -lt (Get-Date) -or !($signingCert.EnhancedKeyUsageList.ObjectId -contains '1.3.6.1.5.5.7.3.3')){throw 'A valid code-signing certificate with its private key is required.'}
if($TimestampUrl.Scheme -notin @('http','https')){throw 'Use the timestamp service provided by your certificate issuer.'}
$signingConfig=Join-Path ([System.IO.Path]::GetTempPath()) ("Playframe-signing-"+[guid]::NewGuid().ToString()+'.json')
try {
  $signingSettings=@{bundle=@{windows=@{certificateThumbprint=$CertificateThumbprint;digestAlgorithm='sha256';timestampUrl=$TimestampUrl.AbsoluteUri;tsp=$true}}}
  [System.IO.File]::WriteAllText($signingConfig,($signingSettings|ConvertTo-Json -Depth 5),[System.Text.UTF8Encoding]::new($false))
  Push-Location -LiteralPath $projectRoot
  try { & node scripts/desktop.mjs build --config $signingConfig; if($LASTEXITCODE -ne 0){throw 'Signed build failed.'} } finally { Pop-Location }
  $buildMarker=Get-Content -LiteralPath (Join-Path $projectRoot 'release/current-build.txt') -Raw
  $appPath=Join-Path (Join-Path $projectRoot 'release') $buildMarker.Trim()
  $releaseVersion=(Get-Content -LiteralPath (Join-Path $projectRoot 'src-tauri/tauri.conf.json') -Raw|ConvertFrom-Json).version
  $installerPath=Join-Path $projectRoot "release/Playframe_${releaseVersion}_x64-setup.exe"
  foreach($signedFile in @($appPath,$installerPath)) {
    $signature=Get-AuthenticodeSignature -LiteralPath $signedFile
    if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $CertificateThumbprint){throw "Signature validation failed: $signedFile"}
  }
  Write-Output 'Verified publisher signatures on Playframe.exe and its installer. Run python scripts/finalize-release.py to create the upload bundle.'
} finally { if(Test-Path -LiteralPath $signingConfig){Remove-Item -LiteralPath $signingConfig} }
