function Get-DemoAdb {
    $command = Get-Command adb -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$command) {
        throw 'ADB was not found. Add Android SDK platform-tools to PATH, then run npm run demo again.'
    }
    $command.Source
}

function Resolve-DemoAndroidDevices {
    param(
        [string]$Adb,
        [string]$Serial,
        [string]$PeerSerial,
        [switch]$SingleAvd
    )

    # A device can disconnect between enumeration and a probe. Ignore it in
    # automatic selection, while still rejecting a failed "adb devices".
    $PSNativeCommandUseErrorActionPreference = $false
    $listing = & $Adb devices 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw 'ADB could not list devices. Run adb devices to diagnose the connection, then retry npm run demo.'
    }
    $ready = @(
        foreach ($entry in $listing) {
            if ($entry -notmatch '^(emulator-\d+)\s+device(?:\s|$)') { continue }
            $device = $Matches[1]
            $boot = & $Adb -s $device shell getprop sys.boot_completed 2>&1
            if ($LASTEXITCODE -ne 0 -or ($boot -join '').Trim() -ne '1') { continue }
            $abi = & $Adb -s $device shell getprop ro.product.cpu.abi 2>&1
            if ($LASTEXITCODE -eq 0 -and ($abi -join '').Trim() -eq 'x86_64') { $device }
        }
    ) | Sort-Object -Unique

    if ($SingleAvd) { $PeerSerial = $null }
    $requested = @($Serial, $PeerSerial) | Where-Object { $_ }
    if ($Serial -and $Serial -eq $PeerSerial) { throw 'Choose two distinct emulator serials.' }
    foreach ($device in $requested) {
        if ($device -notin $ready) {
            throw "$device is not ready. Start that x86_64 emulator and wait for Android to boot, or omit the serial to auto-select."
        }
    }
    if (!$ready) {
        throw 'No booted x86_64 Android emulator is ready. Start one or two in Android Studio Device Manager, wait for the home screen, then run npm run demo. Check adb devices if needed.'
    }

    $remaining = @($ready | Where-Object { $_ -notin $requested })
    if (!$Serial) { $Serial = if ($remaining.Count) { $remaining[0] } else { $PeerSerial } }
    $Serial
    if (!$SingleAvd) {
        if (!$PeerSerial) { $PeerSerial = $remaining | Where-Object { $_ -ne $Serial } | Select-Object -First 1 }
        if ($PeerSerial -and $PeerSerial -ne $Serial) { $PeerSerial }
    }
}
