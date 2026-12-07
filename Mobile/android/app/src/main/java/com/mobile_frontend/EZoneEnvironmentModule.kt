package com.mobile_frontend
import android.media.RingtoneManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class EZoneEnvironmentModule(private val context: ReactApplicationContext): ReactContextBaseJavaModule(context) {
 override fun getName()="EZoneEnvironment"
 override fun getConstants(): Map<String, Any> = mapOf(
     "localDemo" to BuildConfig.EZONE_LOCAL_DEMO,
     "localFirebaseHttps" to (BuildConfig.DEBUG && BuildConfig.EZONE_FIREBASE_LOCAL_HTTPS),
     "backend" to BuildConfig.EZONE_BACKEND,
     "firebaseKey" to BuildConfig.EZONE_FIREBASE_KEY,
     "firebaseProject" to BuildConfig.EZONE_FIREBASE_PROJECT,
 )

 @ReactMethod fun prepareChatPush(promise: Promise) {
     val binding = EZoneNotificationState.prepare(context)
     EZoneFirebasePush.token { token ->
         promise.resolve(token?.let {
             Arguments.createMap().apply {
                 putString("token", it)
                 putString("binding", binding)
             }
         })
     }
 }

 @ReactMethod fun prepareChatNotificationChannel(language: String, promise: Promise) {
     EZoneNotificationState.channel(context, language != "en")
     promise.resolve(null)
 }

 @ReactMethod fun clearChatPush() = EZoneNotificationState.clear(context)

 @ReactMethod fun takeChatPushRoom(promise: Promise) {
     val activity = context.currentActivity ?: return promise.resolve(null)
     activity.runOnUiThread {
         promise.resolve(EZoneNotificationState.take(context, activity.intent))
     }
 }

 @ReactMethod fun takeIncomingCall(promise: Promise) {
     val activity = context.currentActivity ?: return promise.resolve(null)
     activity.runOnUiThread {
         val callId = EZoneNotificationState.takeCall(context, activity.intent)
         promise.resolve(callId?.let { Arguments.createMap().apply { putString("callId", it) } })
     }
 }

 @ReactMethod fun playChatNotification() {
     if (!EZoneNotificationState.foreground) return
     try {
         RingtoneManager.getRingtone(context, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))?.play()
     } catch (_: RuntimeException) {
         // Device sound settings or unavailable audio must not affect chat delivery.
     }
 }

 private val performanceTraces = mutableMapOf<String, () -> Unit>()
 @ReactMethod fun startChatTrace(key: String, name: String) {
     if (name !in setOf("ezone_chat_inbox", "ezone_chat_page")) return
     if (performanceTraces.size >= 32 || performanceTraces.containsKey(key)) return
     EZoneFirebasePush.startTrace(name)?.let { performanceTraces[key] = it }
 }
 @ReactMethod fun stopChatTrace(key: String) { performanceTraces.remove(key)?.invoke() }
 override fun invalidate() {
     performanceTraces.values.forEach { it() }
     performanceTraces.clear()
     super.invalidate()
 }
}
