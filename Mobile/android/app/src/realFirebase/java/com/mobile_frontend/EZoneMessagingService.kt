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
        if (message.data["type"] != "chat") return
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
}
