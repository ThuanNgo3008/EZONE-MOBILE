package com.mobile_frontend

import android.app.NotificationManager
import android.app.NotificationChannel
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.UUID

internal object EZoneNotificationState {
    const val OPEN_ROOM = "com.mobile_frontend.OPEN_CHAT_NOTIFICATION"
    const val OPEN_CALL = "com.mobile_frontend.OPEN_CALL_NOTIFICATION"
    const val BINDING = "binding"
    const val ROOM = "roomId"
    const val CHANNEL = "ezone-chat"
    const val CALL_CHANNEL = "ezone-calls"
    const val CALL_ID = "callId"
    @Volatile var foreground = false
    private val roomPattern = Regex("[A-Za-z0-9_-]{1,200}")
    private const val SEEN = "seenChatMessages"
    private const val SEEN_CALLS = "seenCallInvitations"
    private const val CANCELED_CALLS = "canceledCallInvitations"
    private val callPattern = Regex("[a-f0-9]{32}")

    fun channel(context: Context, vietnamese: Boolean) {
        if (Build.VERSION.SDK_INT >= 26) {
            val notifications = context.getSystemService(NotificationManager::class.java)
            notifications.createNotificationChannel(NotificationChannel(CHANNEL,
                if (vietnamese) "Tin nhắn" else "Messages", NotificationManager.IMPORTANCE_DEFAULT))
            notifications.createNotificationChannel(NotificationChannel(CALL_CHANNEL,
                if (vietnamese) "Cuộc gọi" else "Calls", NotificationManager.IMPORTANCE_HIGH))
        }
    }

    private fun preferences(context: Context) =
        context.getSharedPreferences("ezone.push.private", Context.MODE_PRIVATE)

    @Synchronized fun prepare(context: Context): String =
        preferences(context).getString(BINDING, null) ?: UUID.randomUUID().toString().also {
            preferences(context).edit().putString(BINDING, it).apply()
        }

    @Synchronized fun clear(context: Context) {
        preferences(context).edit().remove(BINDING).remove(SEEN).remove(SEEN_CALLS).remove(CANCELED_CALLS).apply()
        context.getSystemService(NotificationManager::class.java).cancelAll()
    }

    // Called inside withRoom so clearing or rotating the account cannot race a post.
    fun isNewMessage(context: Context, room: String, message: String): Boolean {
        if (!roomPattern.matches(message)) return false
        val store = preferences(context)
        val key = "$room:$message"
        val recent = store.getString(SEEN, null)?.split(',').orEmpty()
        if (recent.contains(key)) return false
        store.edit().putString(SEEN, (recent + key).takeLast(96).joinToString(",")).apply()
        return true
    }

    @Synchronized fun withRoom(
        context: Context, room: String?, binding: String?, action: (String) -> Unit
    ) {
        if (room != null && roomPattern.matches(room) && binding != null &&
            binding == preferences(context).getString(BINDING, null))
            action(room)
    }

    fun take(context: Context, intent: Intent?): String? {
        if (intent?.action != OPEN_ROOM) return null
        var room: String? = null
        withRoom(context, intent.getStringExtra(ROOM), intent.getStringExtra(BINDING)) { room = it }
        intent.action = Intent.ACTION_MAIN
        intent.removeExtra(ROOM)
        intent.removeExtra(BINDING)
        return room
    }

    @Synchronized fun postCall(context: Context, callId: String, binding: String?, expiresAt: Long): Boolean {
        if (!callPattern.matches(callId) || expiresAt <= System.currentTimeMillis() / 1000L) return false
        val store = preferences(context)
        val canceled = store.getString(CANCELED_CALLS, null)?.split(',').orEmpty()
        if (callId in canceled || binding == null || binding != store.getString(BINDING, null)) return false
        val seen = store.getString(SEEN_CALLS, null)?.split(',').orEmpty()
        if (callId in seen) return false
        store.edit().putString(SEEN_CALLS, (seen + callId).takeLast(48).joinToString(",")).apply()
        return true
    }

    @Synchronized fun cancelCall(context: Context, callId: String, binding: String?) {
        if (!callPattern.matches(callId) || binding == null || binding != preferences(context).getString(BINDING, null)) return
        val store = preferences(context)
        val canceled = store.getString(CANCELED_CALLS, null)?.split(',').orEmpty()
        store.edit().putString(CANCELED_CALLS, (canceled + callId).takeLast(48).joinToString(",")).apply()
        store.getString(SEEN_CALLS, null)?.split(',')?.filterNot { it == callId }?.let {
            store.edit().putString(SEEN_CALLS, it.joinToString(",")).apply()
        }
        context.getSystemService(NotificationManager::class.java).cancel(callId, 1)
    }

    @Synchronized fun withCall(context: Context, callId: String?, binding: String?, expiresAt: Long?, action: (String) -> Unit) {
        if (callId == null || !callPattern.matches(callId) || expiresAt == null ||
            expiresAt <= System.currentTimeMillis() / 1000L ||
            callId in preferences(context).getString(CANCELED_CALLS, null)?.split(',').orEmpty() ||
            binding == null || binding != preferences(context).getString(BINDING, null)) return
        action(callId)
    }

    fun takeCall(context: Context, intent: Intent?): String? {
        if (intent?.action != OPEN_CALL) return null
        var call: String? = null
        withCall(context, intent.getStringExtra(CALL_ID), intent.getStringExtra(BINDING),
            intent.getLongExtra("expiresAt", 0L)) { call = it }
        intent.action = Intent.ACTION_MAIN
        intent.removeExtra(CALL_ID)
        intent.removeExtra(BINDING)
        intent.removeExtra("expiresAt")
        return call
    }
}
