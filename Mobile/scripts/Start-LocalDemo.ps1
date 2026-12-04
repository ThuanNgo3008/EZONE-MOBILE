param([string]$Serial = 'emulator-5554', [switch]$Stop, [string]$SmartModelDirectory, [string]$ModerationModelDirectory, [string]$MediaToolDirectory, [switch]$Bundled, [switch]$Calling, [string]$PeerSerial)
function Test-DemoMetroReady($Response) {
    $content = if ($Response.Content -is [byte[]]) {
        [Text.Encoding]::UTF8.GetString($Response.Content)
    } else { [string]$Response.Content }
    return $content -eq 'packager-status:running'
}
function Invoke-DemoAdb([string]$Device, [string[]]$Command, [int]$TimeoutMs = 5000) {
    $info = [Diagnostics.ProcessStartInfo]::new($adb)
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.ArgumentList.Add('-s'); $info.ArgumentList.Add($Device)
    foreach ($argument in $Command) { $info.ArgumentList.Add($argument) }
    $client = $null
    try {
        $client = [Diagnostics.Process]::Start($info)
        $output = $client.StandardOutput.ReadToEndAsync()
        $errors = $client.StandardError.ReadToEndAsync()
        if (!$client.WaitForExit($TimeoutMs)) {
            $client.Kill() # Only this client, never the ADB server or emulator.
            throw "ADB timed out on $Device."
        }
        $result = $output.GetAwaiter().GetResult().Trim()
        if ($client.ExitCode -ne 0) {
            $reason = $errors.GetAwaiter().GetResult().Trim()
            if (!$reason) { $reason = $result }
            throw "ADB $($Command -join ' ') failed on ${Device} ($($client.ExitCode)): $reason"
        }
        $result
    } finally { if ($client) { $client.Dispose() } }
}
function Invoke-DemoAdbCleanup([string]$Device, [string[]]$Command) {
    try { $null = Invoke-DemoAdb $Device $Command }
    catch { Write-Warning "Device cleanup unavailable on $Device. Host cleanup will continue." }
}
$ErrorActionPreference = 'Stop'
$appId = if ($Bundled) { 'com.mobile_frontend.localdemo' } else { 'com.mobile_frontend' }
$portsToMap = if ($Bundled) { @('5044','9099') } else { @('8081','5044','9099') }
$stateRoot = Join-Path ([IO.Path]::GetTempPath()) 'EZone-local-demo'
$activeFile = Join-Path $stateRoot 'active.json'
if ($Stop) {
    if (!(Test-Path -LiteralPath $activeFile)) { throw 'No local demo launcher state.' }
    $active = Get-Content -LiteralPath $activeFile -Raw | ConvertFrom-Json
    $target = [IO.Path]::GetFullPath($active.stopFile)
    if (!$target.StartsWith([IO.Path]::GetFullPath($stateRoot) + [IO.Path]::DirectorySeparatorChar)) {
        throw 'Invalid local stop-file location.'
    }
    Set-Content -LiteralPath $target -Value 'stop'
    Write-Host 'Shutdown requested. The launcher waits for fixture and emulator cleanup.'
    return
}
if (Test-Path -LiteralPath $activeFile) {
    $active = Get-Content -LiteralPath $activeFile -Raw | ConvertFrom-Json
    if ($active.running -and (Get-Process -Id $active.launcherPid -ErrorAction SilentlyContinue)) {
        throw 'A local demo launcher is already running. Use -Stop first.'
    }
}
$mobile = Split-Path -Parent $PSScriptRoot
$repo = Split-Path -Parent $mobile
$firebase = Join-Path $repo 'Backend/FirestoreEmulator'
$dll = Join-Path $repo 'Backend/WebChatEIU.IntegrationTests/bin/Debug/net8.0/WebChatEIU.IntegrationTests.dll'
if (!(Test-Path -LiteralPath $dll)) { throw 'Build WebChatEIU.IntegrationTests once before launching.' }
$adb = (Get-Command adb -ErrorAction Stop).Source
if ($PeerSerial -and (!$Bundled -or $PeerSerial -eq $Serial)) { throw 'A second, distinct device requires -Bundled.' }
$devices = @($Serial)
if ($PeerSerial) { $devices += $PeerSerial }
foreach ($device in $devices) {
    if ((Invoke-DemoAdb $device @('get-state')) -ne 'device') { throw "ADB device $device is unavailable." }
    $emulator = $device -match '^emulator-\d+$'
    if ($emulator) {
        $avd = ((Invoke-DemoAdb $device @('emu','avd','name')) -split '\n' | Select-Object -First 1).Trim()
        if ($avd -eq 'EZone_API35_Standard_2') {
            if (!$Bundled) { throw 'The second standard AVD requires the isolated -Bundled app.' }
        } elseif ($avd -notin 'EZone_API35_Standard','Pixel_9','Pixel_9_2') {
            throw "Unsupported demo AVD: $avd."
        }
    } elseif (!$Bundled) { throw 'Non-emulator devices require the isolated -Bundled app.' }
    if ((Invoke-DemoAdb $device @('shell','getprop','sys.boot_completed')) -ne '1') { throw "Android has not completed booting on $device." }
    if ((Invoke-DemoAdb $device @('shell','pm','path',$appId)) -notmatch '(?m)^package:') {
        throw "Install $appId on $device before starting the demo."
    }
}
$busy = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in 5044, 8085, 9099, 4405, 4505, 9150 -or (!$Bundled -and $_.LocalPort -eq 8081) -or ($SmartModelDirectory -and $_.LocalPort -eq 5055) -or ($ModerationModelDirectory -and $_.LocalPort -eq 5056) }
if ($busy) { throw 'A required demo port is occupied; no existing service will be stopped.' }
$run = Join-Path $stateRoot ([Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $run -Force | Out-Null
$stopFile = Join-Path $run 'stop'
$names = @('EZONE_TEST_PROJECT_ID','FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST',
    'GOOGLE_APPLICATION_CREDENTIALS','FIREBASE_TOKEN','CI','FIREBASE_CLI_DISABLE_TELEMETRY',
    'EZONE_ANDROID_LOCAL_RUNTIME','EZONE_ANDROID_STOP_FILE','EZONE_LOCAL_SMART_MATCH','EZONE_LOCAL_MODERATION','EZONE_LOCAL_CALLING','Sharing__Enabled','Sharing__Root','Sharing__FFmpeg','Sharing__FFprobe')
$saved = @{}
foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
$backend = $null; $metro = $null; $ai = $null; $moderation = $null
$mapped = @{}; $started = @()
$previousMappings = @{}
foreach ($device in $devices) {
    $previousMappings[$device] = @{}
    foreach ($line in ((Invoke-DemoAdb $device @('reverse','--list')) -split '\r?\n')) {
        if ($line -match 'tcp:(8081|5044|9099)\s+(\S+)') { $previousMappings[$device][$Matches[1]] = $Matches[2] }
    }
}
try {
    $env:EZONE_TEST_PROJECT_ID = 'demo-ezone-regression'
    $env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085'
    $env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
    $env:GOOGLE_APPLICATION_CREDENTIALS = $null
    $env:FIREBASE_TOKEN = $null
    $env:CI = 'true'; $env:FIREBASE_CLI_DISABLE_TELEMETRY = 'true'
    $env:EZONE_ANDROID_LOCAL_RUNTIME = '1'; $env:EZONE_ANDROID_STOP_FILE = $stopFile
    $env:Sharing__Enabled='false'
    $env:Sharing__Root=$null; $env:Sharing__FFmpeg=$null; $env:Sharing__FFprobe=$null
    if($MediaToolDirectory){
        $tools=(Resolve-Path -LiteralPath $MediaToolDirectory).Path
        if(!(Test-Path (Join-Path $tools 'ffmpeg.exe')) -or !(Test-Path (Join-Path $tools 'ffprobe.exe'))){throw 'Approved FFmpeg tools unavailable.'}
        $env:Sharing__Enabled='true';$env:Sharing__Root=Join-Path $run 'objects'
        $env:Sharing__FFmpeg=Join-Path $tools 'ffmpeg.exe';$env:Sharing__FFprobe=Join-Path $tools 'ffprobe.exe'
    }
    $env:EZONE_LOCAL_SMART_MATCH = $null
    $env:EZONE_LOCAL_MODERATION = $null
    $env:EZONE_LOCAL_CALLING = if ($Calling -and $Bundled) { '1' } else { $null }
    if ($ModerationModelDirectory) {
        $moderationPath = (Resolve-Path -LiteralPath $ModerationModelDirectory).Path
        $moderationPython = Join-Path $moderationPath 'venv/Scripts/python.exe'
        if (!(Test-Path -LiteralPath $moderationPython)) { throw 'Prepare the separately approved moderation runtime first.' }
        $moderationScript = Join-Path $repo 'Backend/SmartMatchingAI/moderation_server.py'
        $moderation = Start-Process $moderationPython -WindowStyle Hidden -PassThru `
            -ArgumentList @(('"'+$moderationScript+'"'),'--directory',('"'+$moderationPath+'"')) `
            -RedirectStandardOutput (Join-Path $run 'moderation.log') -RedirectStandardError (Join-Path $run 'moderation-error.log')
        $moderationReady = $false
        for ($attempt=0; $attempt -lt 30; $attempt++) {
            if ($moderation.HasExited) { throw 'Local moderation failed to initialize; inspect moderation-error.log.' }
            try { $null=Invoke-RestMethod 'http://127.0.0.1:5056/health' -NoProxy -TimeoutSec 1; $moderationReady=$true; break } catch { }
            Start-Sleep -Seconds 1
        }
        if (!$moderationReady) { throw 'Local moderation did not become ready.' }
        $env:EZONE_LOCAL_MODERATION='1'
    }
    if ($SmartModelDirectory) {
        $modelPath = (Resolve-Path -LiteralPath $SmartModelDirectory).Path
        $aiPython = Join-Path $modelPath 'venv/Scripts/python.exe'
        if (!(Test-Path -LiteralPath $aiPython)) { throw 'Run approved SmartMatchingAI/setup_runtime.py first.' }
        $aiScript = Join-Path $repo 'Backend/SmartMatchingAI/server.py'
        $ai = Start-Process $aiPython -WindowStyle Hidden -PassThru `
            -ArgumentList @(('"'+$aiScript+'"'),'--directory',('"'+$modelPath+'"')) `
            -RedirectStandardOutput (Join-Path $run 'ai.log') -RedirectStandardError (Join-Path $run 'ai-error.log')
        $aiReady = $false
        for ($attempt=0; $attempt -lt 30; $attempt++) {
            if ($ai.HasExited) { throw 'Local AI failed to initialize; inspect ai-error.log.' }
            try { $null=Invoke-RestMethod 'http://127.0.0.1:5055/health' -TimeoutSec 1; $aiReady=$true; break } catch { }
            Start-Sleep -Seconds 1
        }
        if (!$aiReady) { throw 'Local AI did not become ready.' }
        $env:EZONE_LOCAL_SMART_MATCH='1'
    }
    $backend = Start-Process node -WorkingDirectory $firebase -WindowStyle Hidden -PassThru `
        -ArgumentList @('node_modules/firebase-tools/lib/bin/firebase.js','emulators:exec','--only','firestore,auth',
            '--project','demo-ezone-regression','--config','firebase.json',
            '"dotnet test ../WebChatEIU.IntegrationTests/WebChatEIU.IntegrationTests.csproj --no-build --no-restore --filter FullyQualifiedName~AndroidLocalRuntimeTests"') `
        -RedirectStandardOutput (Join-Path $run 'backend.log') -RedirectStandardError (Join-Path $run 'backend-error.log')
    if (!$Bundled) { $metro = Start-Process node -WorkingDirectory $mobile -WindowStyle Hidden -PassThru `
        -ArgumentList @('node_modules/react-native/cli.js','start','--config','metro.local-demo.config.js',
            '--host','127.0.0.1','--port','8081','--no-interactive') `
        -RedirectStandardOutput (Join-Path $run 'metro.log') -RedirectStandardError (Join-Path $run 'metro-error.log') }
    @{launcherPid=$PID;stopFile=$stopFile;running=$true;logs=$run} | ConvertTo-Json | Set-Content -LiteralPath $activeFile
    $ready = $false
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        if (Test-Path -LiteralPath $stopFile) { throw 'Local startup cancelled by operator.' }
        if ($backend.HasExited -or ($metro -and $metro.HasExited)) { throw "A demo service exited. Inspect $run" }
        try {
            $null = Invoke-RestMethod 'http://127.0.0.1:5044/api/test-dev-identity/evidence' -TimeoutSec 1
            if ($Bundled) { $ready = $true; break }
            $status = Invoke-WebRequest 'http://127.0.0.1:8081/status' -TimeoutSec 1
            if (Test-DemoMetroReady $status) { $ready = $true; break }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if (!$ready) { throw "Guarded local services did not become ready. Inspect $run" }
    foreach ($device in $devices) {
        $mapped[$device] = @()
        foreach ($port in $portsToMap) {
            $mapped[$device] += $port
            $null = Invoke-DemoAdb $device @('reverse',"tcp:$port","tcp:$port")
        }
        $null = Invoke-DemoAdb $device @('shell','am','force-stop',$appId)
        $started += $device
        $launch = Invoke-DemoAdb $device @('shell','am','start','-n',"$appId/com.mobile_frontend.MainActivity") 12000
        if ($launch -match '(?im)^Error') { throw "App launch failed on $device." }
    }
    Write-Host "Local demo running. Logs: $run"
    if ($Bundled) { Write-Host 'Bundled local app: normal Login, encrypted local session storage, no Metro.' }
    else { Write-Host 'Tap Local test login. Tokens stay in memory; process restart is signed out.' }
    Write-Host 'Stop from another terminal: pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop'
    while (!(Test-Path -LiteralPath $stopFile) -and !$backend.HasExited -and (!$metro -or !$metro.HasExited)) {
        Start-Sleep -Milliseconds 500
    }
}
finally {
    Set-Content -LiteralPath $stopFile -Value 'stop'
    foreach ($device in $started) { Invoke-DemoAdbCleanup $device @('shell','am','force-stop',$appId) }
    if ($backend -and !$backend.HasExited) {
        if (!$backend.WaitForExit(30000)) { Write-Warning "Backend cleanup still running; inspect $run. Do not start another demo." }
    }
    # Disposable media must not outlive its in-memory emulator fixture. Never
    # remove another run's files or race an active backend holding an object.
    if ($MediaToolDirectory -and (!$backend -or $backend.HasExited)) {
        $ownedObjects = [IO.Path]::GetFullPath((Join-Path $run 'objects'))
        $expectedRun = [IO.Path]::GetFullPath($run)
        $expectedRoot = [IO.Path]::GetFullPath($stateRoot) + [IO.Path]::DirectorySeparatorChar
        if (!$expectedRun.StartsWith($expectedRoot, [StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($expectedRun) -notmatch '^[a-f0-9]{32}$' -or
            [IO.Path]::GetDirectoryName($ownedObjects) -ne $expectedRun) {
            throw 'Refusing cleanup outside the task-owned media directory.'
        }
        if (Test-Path -LiteralPath $ownedObjects) {
            # Non-recursive and allowlisted: unexpected files remain for review.
            Get-ChildItem -LiteralPath $ownedObjects -File | Where-Object {
                $_.Name -match '^[a-f0-9]{64}\.(input|data)$'
            } | ForEach-Object { Remove-Item -LiteralPath $_.FullName }
        }
    }
    if ($metro -and !$metro.HasExited) {
        Get-CimInstance Win32_Process | Where-Object {
            $_.ParentProcessId -eq $metro.Id -and $_.Name -eq 'node.exe'
        } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
        Stop-Process -Id $metro.Id
    }
    if ($ai -and !$ai.HasExited) { Stop-Process -Id $ai.Id }
    if ($moderation -and !$moderation.HasExited) { Stop-Process -Id $moderation.Id }
    foreach ($device in $devices) {
        foreach ($port in $mapped[$device]) {
            if ($previousMappings[$device].ContainsKey($port)) { Invoke-DemoAdbCleanup $device @('reverse',"tcp:$port",$previousMappings[$device][$port]) }
            else { Invoke-DemoAdbCleanup $device @('reverse','--remove',"tcp:$port") }
        }
    }
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
    @{launcherPid=$PID;stopFile=$stopFile;running=$false;logs=$run} | ConvertTo-Json | Set-Content -LiteralPath $activeFile
    Write-Host 'Local launcher stopped. Source entry points and normal Metro were never changed.'
}
