# PowerShell 7.4+. Uses Cloud Firebase and the existing ASP.NET Core project.
[CmdletBinding()]
param(
    [ValidatePattern('^emulator-\d+$')][string]$Serial,
    [ValidatePattern('^emulator-\d+$')][string]$PeerSerial,
    [string]$SmartModelDirectory,
    [string]$ModerationModelDirectory,
    [string]$MediaToolsDirectory,
    [switch]$AllowVerifiedEiu,
    [switch]$OfflineBuild,
    [switch]$SingleAvd,
    [switch]$Calling,
    [switch]$Stop
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$stateRoot = Join-Path ([IO.Path]::GetTempPath()) 'EZone-real-firebase-demo'
$activeFile = Join-Path $stateRoot 'active.json'
function Get-RunningDemo {
    if (Test-Path -LiteralPath $activeFile) {
        $active = Get-Content -LiteralPath $activeFile -Raw | ConvertFrom-Json
        if ($active.running -and (Get-Process -Id $active.pid -ErrorAction SilentlyContinue)) { $active }
    }
}
$active = Get-RunningDemo
if ($Stop) {
    if (!$active) { throw 'No running real Firebase demo launcher was found.' }
    $id = [guid]::ParseExact($active.run, 'N').ToString('N')
    Set-Content -LiteralPath (Join-Path $stateRoot "$id/stop") -Value 'stop'
    Write-Host 'Real Firebase demo shutdown requested.'
    return
}
if ($active) { throw 'The real Firebase demo is already running. Use -Stop first.' }
if ($Calling -and $SingleAvd) { throw 'Use both demo AVDs for foreground calling.' }
. (Join-Path $PSScriptRoot 'DemoAndroidDevices.ps1')
$adb = Get-DemoAdb
$serials = @(Resolve-DemoAndroidDevices -Adb $adb -Serial $Serial -PeerSerial $PeerSerial -SingleAvd:$SingleAvd)
$callingEnabled = $Calling -and $serials.Count -eq 2
if ($Calling -and !$callingEnabled) { Write-Host 'Two-device calling is unavailable with one emulator.' }
Write-Host "Selected Android emulators: $($serials -join ', ')"
if ($MediaToolsDirectory) {
    $MediaToolsDirectory = (Resolve-Path -LiteralPath $MediaToolsDirectory).Path
    foreach ($binary in @('ffmpeg.exe', 'ffprobe.exe')) {
        if (!(Test-Path -LiteralPath (Join-Path $MediaToolsDirectory $binary) -PathType Leaf)) {
            throw 'Provide the approved local FFmpeg/FFprobe directory.'
        }
    }
}
if ($env:FIREBASE_AUTH_EMULATOR_HOST -or $env:FIRESTORE_EMULATOR_HOST) {
    throw 'Remove Firebase Emulator environment variables before running the Cloud demo.'
}
if (!$env:GOOGLE_APPLICATION_CREDENTIALS -or
    (Get-Content -LiteralPath $env:GOOGLE_APPLICATION_CREDENTIALS -Raw | ConvertFrom-Json).project_id -ne 'ezone-afa80') {
    throw 'Set GOOGLE_APPLICATION_CREDENTIALS locally to the approved ezone-afa80 service account file.'
}
$mobile = Split-Path $PSScriptRoot
$repo = Split-Path $mobile
$android = Join-Path $mobile 'android'
$backend = Join-Path $repo 'Backend/WebChatEIU'
$ai = Join-Path $repo 'Backend/SmartMatchingAI'
$ports = @(5443)
if ($SmartModelDirectory) { $ports += 5055 }
if ($ModerationModelDirectory) { $ports += 5056 }
if (Get-NetTCPConnection -LocalPort $ports -State Listen -ErrorAction SilentlyContinue) {
    throw 'A Cloud demo port is already in use. Existing listeners were left alone.'
}

function Install-VerifiedDemoApk([string]$device, [string]$apk, [string]$expectedSha256) {
    & $adb -s $device install -r $apk
    $installedApk = (& $adb -s $device shell pm path com.mobile_frontend.firebaseqa) |
        Select-String '^package:(/data/app/[A-Za-z0-9_./~+=-]+/base\.apk)$'
    if (!$installedApk) { throw "The installed realFirebase APK was not found on $device." }
    $baseApk = $installedApk.Matches[0].Groups[1].Value
    $checksum = (& $adb -s $device shell sha256sum $baseApk) -join ' '
    if ($checksum -notmatch '^([0-9a-fA-F]{64})\s' -or $Matches[1] -ne $expectedSha256) {
        throw "The installed APK on $device does not match this demo build (SHA-256)."
    }
    Write-Host "APK SHA-256 verified on $device."
}

function Start-DemoProcess($executable, $arguments, $name, $environment = @{}) {
    $options = @{
        FilePath=$executable; ArgumentList=$arguments; WorkingDirectory=$backend
        PassThru=$true; WindowStyle='Hidden'; Environment=$environment
        RedirectStandardOutput=(Join-Path $run "$name.log")
        RedirectStandardError=(Join-Path $run "$name-error.log")
    }
    Start-Process @options
}

function Wait-DemoHealth($process, [string]$address, [string]$trustedCa) {
    $handler = [Net.Http.SocketsHttpHandler]::new()
    $handler.UseProxy = $false
    $handler.AllowAutoRedirect = $false
    $client = [Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(2)
    $root = $null
    $lastFailure = 'No successful response'
    try {
        if ($trustedCa) {
            $root = [Security.Cryptography.X509Certificates.X509Certificate2]::new($trustedCa)
            $policy = [Security.Cryptography.X509Certificates.X509ChainPolicy]::new()
            $policy.TrustMode = 'CustomRootTrust'
            # This per-run dev CA has no online revocation service. Chain and hostname are still verified.
            $policy.RevocationMode = 'NoCheck'
            $null = $policy.CustomTrustStore.Add($root)
            $handler.SslOptions.CertificateChainPolicy = $policy
        }
        for ($attempt = 0; $attempt -lt 40; $attempt++) {
            if ($process.HasExited) { throw "Demo process exited before becoming healthy. Inspect $run." }
            try {
                $response = $client.GetAsync($address).GetAwaiter().GetResult()
                try {
                    if ($response.IsSuccessStatusCode) { return }
                    $lastFailure = "HTTP $([int]$response.StatusCode)"
                } finally { $response.Dispose() }
            } catch { $lastFailure = $_.Exception.GetBaseException().Message }
            Start-Sleep -Milliseconds 600
        }
    } finally {
        $client.Dispose()
        if ($root) { $root.Dispose() }
    }
    throw "Demo service did not become ready. $lastFailure. Inspect $run."
}

function Start-DemoModel([string]$directory, [string]$entry, [int]$port, [string]$name) {
    $directory = (Resolve-Path -LiteralPath $directory).Path
    $python = Join-Path $directory 'venv/Scripts/python.exe'
    if (!(Test-Path -LiteralPath $python -PathType Leaf)) { throw "Install the existing $name runtime first." }
    $worker = Start-DemoProcess $python @(('"' + (Join-Path $ai $entry) + '"'), '--directory', ('"' + $directory + '"')) $name
    $workers.Add($worker)
    Wait-DemoHealth $worker "http://127.0.0.1:$port/health"
    Write-Host "$name model ready."
}

function New-DemoTls([string]$publicResource, [string]$pfx, [string]$password) {
    $hash = [Security.Cryptography.HashAlgorithmName]::SHA256
    $padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
    $now = [DateTimeOffset]::UtcNow
    $caKey = [Security.Cryptography.RSA]::Create(3072)
    $serverKey = [Security.Cryptography.RSA]::Create(2048)
    $ca = $publicCa = $leaf = $server = $null
    try {
        $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=EZone loopback QA CA', $caKey, $hash, $padding)
        $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true,$true,0,$true))
        $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new('KeyCertSign,CrlSign',$true))
        $ca = $request.CreateSelfSigned($now.AddMinutes(-5), $now.AddDays(2))
        $publicCa = [Security.Cryptography.X509Certificates.X509Certificate2]::new($ca.Export('Cert'))
        $certificate = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=localhost', $serverKey, $hash, $padding)
        $certificate.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false,$false,0,$true))
        $certificate.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new('DigitalSignature,KeyEncipherment',$true))
        $usage = [Security.Cryptography.OidCollection]::new()
        $null = $usage.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1'))
        $certificate.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($usage,$true))
        $names = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
        $names.AddDnsName('localhost')
        $certificate.CertificateExtensions.Add($names.Build())
        $leaf = $certificate.Create($ca, $now.AddMinutes(-3), $now.AddDays(1), [Security.Cryptography.RandomNumberGenerator]::GetBytes(16))
        $server = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::CopyWithPrivateKey($leaf,$serverKey)
        $chain = [Security.Cryptography.X509Certificates.X509Certificate2Collection]::new()
        $null = $chain.Add($server)
        $null = $chain.Add($publicCa)
        [IO.File]::WriteAllBytes($pfx, $chain.Export('Pkcs12',$password))
        [IO.File]::WriteAllText($publicResource, $publicCa.ExportCertificatePem())
    } finally {
        foreach ($item in @($server,$leaf,$publicCa,$ca,$serverKey,$caKey)) { if ($item) { $item.Dispose() } }
    }
}

$id = [guid]::NewGuid().ToString('N')
$run = Join-Path $stateRoot $id
$null = New-Item -ItemType Directory -Path $run -Force
$stopFile = Join-Path $run 'stop'
$pfx = Join-Path $run 'server.pfx'
$caDirectory = Join-Path $android 'app/build/ezone-cloud-demo-tls/raw'
$null = New-Item -ItemType Directory -Path $caDirectory -Force
$publicCa = Join-Path $caDirectory 'ezone_cloud_demo_ca.pem'
$workers = [Collections.Generic.List[Diagnostics.Process]]::new()
$mapped = [Collections.Generic.List[string]]::new()
# Serialize the claim so concurrent launchers cannot start duplicate workers.
$claim = [IO.File]::Open((Join-Path $stateRoot 'launcher.lock'), 'OpenOrCreate', 'Write', 'None')
try {
    if (Get-RunningDemo) { throw 'The real Firebase demo is already running. Use -Stop first.' }
    @{run=$id;pid=$PID;running=$true} | ConvertTo-Json -Compress | Set-Content -LiteralPath $activeFile
} finally {
    $claim.Dispose()
}
try {
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    New-DemoTls $publicCa $pfx $password
    if ($SmartModelDirectory) { Start-DemoModel $SmartModelDirectory 'server.py' 5055 'smart-matching' }
    if ($ModerationModelDirectory) { Start-DemoModel $ModerationModelDirectory 'moderation_server.py' 5056 'moderation' }

    $project = Join-Path $backend 'WebChatEIU.csproj'
    dotnet build $project -c Debug --no-restore -v quiet
    $dll = Join-Path $backend 'bin/Debug/net8.0/WebChatEIU.dll'
    $server = Start-DemoProcess (Get-Command dotnet).Source @(('"' + $dll + '"')) 'backend' @{
        ASPNETCORE_ENVIRONMENT = 'Production'
        DOTNET_ENVIRONMENT = 'Production'
        CloudDemo__Enabled = 'true'
        CloudDemo__AllowVerifiedEiu = ([bool]$AllowVerifiedEiu) ? 'true' : 'false'
        CloudDemo__TlsPfx = $pfx
        CloudDemo__TlsPassword = $password
        Notifications__Enabled = 'true'
        'Logging__LogLevel__WebChatEIU.Services.FirebaseChatPush' = 'Information'
        ConversationInbox__UseActivityOrder = 'true'
        SmartMatching__Enabled = ([bool]$SmartModelDirectory) ? 'true' : 'false'
        Moderation__Enabled = ([bool]$ModerationModelDirectory) ? 'true' : 'false'
        Sharing__Enabled = ([bool]$MediaToolsDirectory) ? 'true' : 'false'
        Sharing__Root = Join-Path $stateRoot 'private-media'
        Sharing__FFmpeg = $MediaToolsDirectory ? (Join-Path $MediaToolsDirectory 'ffmpeg.exe') : $null
        Sharing__FFprobe = $MediaToolsDirectory ? (Join-Path $MediaToolsDirectory 'ffprobe.exe') : $null
        Calling__Enabled = $callingEnabled ? 'true' : 'false'
    }
    $workers.Add($server)
    Wait-DemoHealth $server 'https://localhost:5443/healthz' $publicCa
    Write-Host 'Backend localhost HTTPS verified against the generated CA.'

    Push-Location -LiteralPath $android
    try {
        $gradleOptions = @(':app:assembleRealFirebase','-PEZoneLocalFirebaseHttps=true',
            '-PEZoneBackendUrl=https://localhost:5443','-PreactNativeArchitectures=x86_64','--console=plain')
        if ($OfflineBuild) { $gradleOptions += '--offline' }
        & .\gradlew.bat @gradleOptions
    } finally { Pop-Location }
    $apk = Join-Path $android 'app/build/outputs/apk/realFirebase/app-realFirebase.apk'
    $apkSha256 = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash
    Write-Host "Demo build APK SHA-256: $apkSha256"
    if ($SingleAvd) {
        Write-Host "Idle window started $([DateTimeOffset]::UtcNow.ToString('O')). Logs: $run"
        for ($second = 0; $second -lt 60; $second++) {
            if (Test-Path -LiteralPath $stopFile) { return }
            if ($server.HasExited) { throw "The local backend exited. Inspect $run." }
            Start-Sleep -Seconds 1
        }
        Write-Host "Idle window ended $([DateTimeOffset]::UtcNow.ToString('O'))."
    }
    foreach ($device in $serials) {
        if (Test-Path -LiteralPath $stopFile) { return }
        Install-VerifiedDemoApk $device $apk $apkSha256
    }
    foreach ($device in $serials) {
        if (Test-Path -LiteralPath $stopFile) { return }
        & $adb -s $device reverse --no-rebind tcp:5443 tcp:5443
        $mapped.Add($device)
        & $adb -s $device shell am start -W -n 'com.mobile_frontend.firebaseqa/com.mobile_frontend.MainActivity'
        $appProcess = (& $adb -s $device shell pidof com.mobile_frontend.firebaseqa).Trim()
        $deviceHealth = $null
        for ($attempt = 0; $attempt -lt 8; $attempt++) {
            $deviceHealth = & $adb -s $device logcat -d "--pid=$appProcess" -s 'EZoneCloudDemo:I'
            if ($deviceHealth -match 'Device HTTPS health (response|failed)') { break }
            Start-Sleep -Milliseconds 500
        }
        if (!($deviceHealth -match 'Device HTTPS health response: 204')) {
            $deviceHealth | Select-String 'Device HTTPS health (response|failed)' | Write-Host
            throw "The Android app did not verify the localhost HTTPS endpoint on $device."
        }
        Write-Host "Device HTTPS health verified on $device (204)."
    }
    Write-Host "Cloud Firebase demo running on $($serials -join ', '). Logs: $run"
    Write-Host 'Stop from a second terminal with Start-RealFirebaseDemo.ps1 -Stop.'
    while (!(Test-Path -LiteralPath $stopFile)) {
        if ($server.HasExited) { throw "The local backend exited. Inspect $run." }
        Start-Sleep -Seconds 1
    }
} finally {
    foreach ($device in $mapped) {
        try {
            $reverse = (& $adb -s $device reverse --list) -join [Environment]::NewLine
            if ($reverse -match '(?m)\btcp:5443\s+tcp:5443\s*$') {
                & $adb -s $device reverse --remove tcp:5443
            }
        } catch { Write-Warning "Could not remove the demo reverse mapping on $device." }
    }
    foreach ($process in $workers) {
        if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }
        $process.Dispose()
    }
    if (Test-Path -LiteralPath $pfx) { Remove-Item -LiteralPath $pfx }
    @{run=$id;pid=$PID;running=$false} | ConvertTo-Json -Compress | Set-Content -LiteralPath $activeFile
}
