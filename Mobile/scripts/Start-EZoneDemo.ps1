[CmdletBinding()]
param([switch]$SingleAvd)

$ErrorActionPreference = 'Stop'

$launcher = Join-Path $PSScriptRoot 'Start-RealFirebaseDemo.ps1'

if ($SingleAvd) {
    Write-Host 'Starting EZone authentication demo (one AVD)...'
    & pwsh -NoProfile -File $launcher -SingleAvd -AllowVerifiedEiu
    exit $LASTEXITCODE
}

$modelRoot = Join-Path $env:USERPROFILE '.codex\visualizations\2026\11\03\01a1a050-d680-7563-ad6d-24673ec37966'

$smart = $env:EZONE_SMART_MODEL_DIR
if (!$smart) { $smart = Join-Path $modelRoot 'smart-runtime' }

$moderation = $env:EZONE_MODERATION_MODEL_DIR
if (!$moderation) { $moderation = Join-Path $modelRoot 'moderation-model' }

foreach ($directory in @($smart, $moderation)) {
    if (!(Test-Path -LiteralPath $directory -PathType Container)) {
        throw "AI model directory not found: $directory"
    }
}

$media = $env:EZONE_MEDIA_TOOLS_DIR

if (!$media) {
    $ffmpeg = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
    $ffprobe = Get-Command ffprobe.exe -ErrorAction SilentlyContinue

    if ($ffmpeg -and $ffprobe) {
        $ffmpegDir = Split-Path $ffmpeg.Source
        $ffprobeDir = Split-Path $ffprobe.Source

        if ($ffmpegDir -eq $ffprobeDir) {
            $media = $ffmpegDir
        }
    }
}

if (!$media) {
    throw 'FFmpeg not found. Set EZONE_MEDIA_TOOLS_DIR to the folder containing ffmpeg.exe and ffprobe.exe.'
}

foreach ($filename in @('ffmpeg.exe', 'ffprobe.exe')) {
    if (!(Test-Path -LiteralPath (Join-Path $media $filename) -PathType Leaf)) {
        throw "Missing $filename in $media"
    }
}

Write-Host 'Starting EZone 2.0 full demo (two AVDs)...'

& pwsh -NoProfile -File $launcher `
    -SmartModelDirectory $smart `
    -ModerationModelDirectory $moderation `
    -MediaToolsDirectory $media `
    -Calling `
    -AllowVerifiedEiu

exit $LASTEXITCODE