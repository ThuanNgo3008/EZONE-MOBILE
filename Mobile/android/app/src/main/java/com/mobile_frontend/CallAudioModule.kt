package com.mobile_frontend

import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.LifecycleState

/** Routes foreground call playback through Android's communication devices. */
@Suppress("DEPRECATION")
class CallAudioModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), LifecycleEventListener {
    private val audio = context.getSystemService(AudioManager::class.java)
    private val main = Handler(Looper.getMainLooper())
    private var owner: String? = null
    private var previousSpeaker = false

    init { context.addLifecycleEventListener(this) }

    override fun getName() = "EZoneCallAudio"

    @ReactMethod
    fun begin(id: String, promise: Promise) {
        main.post {
            promise.resolve(runCatching {
                if (context.lifecycleState != LifecycleState.RESUMED ||
                    audio.mode == AudioManager.MODE_IN_CALL) return@runCatching false
                if (owner == null) {
                    if (Build.VERSION.SDK_INT < 31) previousSpeaker = audio.isSpeakerphoneOn
                }
                audio.mode = AudioManager.MODE_IN_COMMUNICATION
                owner = id
                true
            }.getOrDefault(false))
        }
    }

    @ReactMethod
    fun setSpeaker(id: String, enabled: Boolean, promise: Promise) {
        main.post {
            promise.resolve(runCatching {
                if (owner != id || context.lifecycleState != LifecycleState.RESUMED)
                    return@runCatching false
                if (Build.VERSION.SDK_INT >= 31) {
                    if (enabled) {
                        val speaker = audio.availableCommunicationDevices.firstOrNull {
                            it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                        } ?: return@runCatching false
                        audio.setCommunicationDevice(speaker)
                    } else {
                        audio.clearCommunicationDevice()
                        true
                    }
                } else {
                    audio.isSpeakerphoneOn = enabled
                    audio.isSpeakerphoneOn == enabled
                }
            }.getOrDefault(false))
        }
    }

    @ReactMethod
    fun end(id: String) { main.post { if (owner == id) restore() } }

    private fun restore() {
        if (owner == null) return
        owner = null
        runCatching {
            if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice()
            else audio.isSpeakerphoneOn = previousSpeaker
        }
        runCatching {
            // MODE_NORMAL drops this process's request. The observed global
            // mode may still belong to another process or a departing route.
            audio.mode = AudioManager.MODE_NORMAL
        }
    }

    override fun onHostResume() = Unit
    override fun onHostPause() { main.post { restore() } }
    override fun onHostDestroy() { main.post { restore() } }
    override fun invalidate() {
        context.removeLifecycleEventListener(this)
        main.post { restore() }
        super.invalidate()
    }
}
