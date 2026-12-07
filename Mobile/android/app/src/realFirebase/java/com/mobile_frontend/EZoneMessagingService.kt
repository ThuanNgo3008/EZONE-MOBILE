package com.mobile_frontend

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.util.Log
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class EZoneMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        (application as MainApplication).reactHost.currentReactContext
            ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            ?.emit("EZonePushTokenChanged", null)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        when (message.data["type"]) {
            "call" -> {
                handleCallMessage(message)
                return
            }
            "chat" -> Unit
            else -> return
        }
        if (BuildConfig.DEBUG) Log.i("EZonePush", "Chat push received; foreground=${EZoneNotificationState.foreground}")
        if (EZoneNotificationState.foreground) return
        val binding = message.data[EZoneNotificationState.BINDING]
        EZoneNotificationState.withRoom(this, message.data[EZoneNotificationState.ROOM], binding) { room ->
            val notifications = getSystemService(NotificationManager::class.java)
            if (!notifications.areNotificationsEnabled()) {
                if (BuildConfig.DEBUG) Log.i("EZonePush", "Chat notification blocked by app permission")
                return@withRoom
            }
            val vietnamese = message.data["language"] != "en"
            EZoneNotificationState.channel(this, vietnamese)
            if (android.os.Build.VERSION.SDK_INT >= 26 &&
                notifications.getNotificationChannel(EZoneNotificationState.CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE) {
                if (BuildConfig.DEBUG) Log.i("EZonePush", "Chat notification blocked by channel settings")
                return@withRoom
            }
            val messageId = message.data["messageId"] ?: message.messageId?.let {
                android.util.Base64.encodeToString(it.toByteArray(),
                    android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP)
            } ?: return@withRoom
            if (!EZoneNotificationState.isNewMessage(this, room, messageId)) return@withRoom
            val intent = Intent(this, MainActivity::class.java).apply {
                action = EZoneNotificationState.OPEN_ROOM
                data = Uri.fromParts("ezone-chat", room, null)
                putExtra(EZoneNotificationState.ROOM, room)
                putExtra(EZoneNotificationState.BINDING, binding)
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            val tap = PendingIntent.getActivity(
                this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val builder = if (android.os.Build.VERSION.SDK_INT >= 26) {
                Notification.Builder(this, EZoneNotificationState.CHANNEL)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this).setDefaults(Notification.DEFAULT_SOUND)
            }
            notifications.notify(room, 1, builder
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setContentTitle("EZone")
                .setContentText(if (vietnamese) "Bạn có tin nhắn mới" else "You have a new message")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build())
            if (BuildConfig.DEBUG) Log.i("EZonePush", "Chat notification posted")
        }
    }

    private fun handleCallMessage(message: RemoteMessage) {
        val data = message.data
        val callId = data["callId"] ?: return
        val binding = data[EZoneNotificationState.BINDING]
        if (data["event"] == "cancel") {
            EZoneNotificationState.cancelCall(this, callId, binding)
            return
        }
        if (data["event"] != "invite") return
        val expiresAt = data["expiresAt"]?.toLongOrNull() ?: return
        val notifications = getSystemService(NotificationManager::class.java)
        if (!notifications.areNotificationsEnabled()) {
            if (BuildConfig.DEBUG) Log.i("EZonePush", "Call notification blocked by app permission")
            return
        }
        val vietnamese = data["language"] != "en"
        EZoneNotificationState.channel(this, vietnamese)
        if (android.os.Build.VERSION.SDK_INT >= 26 &&
            notifications.getNotificationChannel(EZoneNotificationState.CALL_CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE) {
            if (BuildConfig.DEBUG) Log.i("EZonePush", "Call notification blocked by channel settings")
            return
        }
        if (!EZoneNotificationState.postCall(this, callId, binding, expiresAt)) return
        val intent = Intent(this, MainActivity::class.java).apply {
            action = EZoneNotificationState.OPEN_CALL
            setData(Uri.fromParts("ezone-call", callId, null))
            putExtra(EZoneNotificationState.CALL_ID, callId)
            putExtra(EZoneNotificationState.BINDING, binding)
            putExtra("expiresAt", expiresAt)
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val tap = PendingIntent.getActivity(this, callId.hashCode(), intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val builder = if (android.os.Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(this, EZoneNotificationState.CALL_CHANNEL)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this).setDefaults(Notification.DEFAULT_SOUND)
        }
        notifications.notify(callId, 1, builder
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle(if (vietnamese) "Cuộc gọi EZone đến" else "Incoming EZone call")
            .setContentText(if (vietnamese) "Nhấn để mở EZone và trả lời" else "Tap to open EZone and respond")
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_CALL)
            .build())
        if (BuildConfig.DEBUG) Log.i("EZonePush", "Incoming call notification posted")
    }
}
