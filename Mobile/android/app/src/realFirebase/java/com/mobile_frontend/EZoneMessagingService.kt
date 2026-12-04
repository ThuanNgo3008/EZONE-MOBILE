package com.mobile_frontend

import android.app.Notification
import android.app.NotificationChannel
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
            if (!notifications.areNotificationsEnabled()) return@withRoom
            val vietnamese = message.data["language"] != "en"
            if (android.os.Build.VERSION.SDK_INT >= 26) {
                notifications.createNotificationChannel(NotificationChannel(
                    "ezone-chat", if (vietnamese) "Tin nhắn" else "Messages",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ))
            }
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
                Notification.Builder(this, "ezone-chat")
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this).setDefaults(Notification.DEFAULT_SOUND)
            }
            val sender = when (message.data["senderRole"]) {
                "User1" -> if (vietnamese) "Cáo ẩn danh" else "Anonymous Fox"
                "User2" -> if (vietnamese) "Gấu trúc ẩn danh" else "Anonymous Panda"
                else -> "EZone"
            }
            notifications.notify(room, 1, builder
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setContentTitle(sender)
                .setContentText(if (vietnamese) "Bạn có tin nhắn mới" else "You have a new message")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build())
            if (BuildConfig.DEBUG) Log.i("EZonePush", "Chat notification posted")
        }
    }
}
