package com.mobile_frontend

import android.app.NotificationManager
import android.app.NotificationChannel
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.UUID

internal object EZoneNotificationState {
    const val OPEN_ROOM = "com.mobile_frontend.OPEN_CHAT_NOTIFICATION"
    const val BINDING = "binding"
    const val ROOM = "roomId"
    const val CHANNEL = "ezone-chat"
    @Volatile var foreground = false
    private val roomPattern = Regex("[A-Za-z0-9_-]{1,200}")
    private const val SEEN = "seenChatMessages"

    fun channel(context: Context, vietnamese: Boolean) {
        if (Build.VERSION.SDK_INT >= 26) {
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, if (vietnamese) "Tin nhắn" else "Messages",
                    NotificationManager.IMPORTANCE_DEFAULT),
            )
        }
    }

    private fun preferences(context: Context) =
        context.getSharedPreferences("ezone.push.private", Context.MODE_PRIVATE)

    @Synchronized fun prepare(context: Context): String =
        preferences(context).getString(BINDING, null) ?: UUID.randomUUID().toString().also {
            preferences(context).edit().putString(BINDING, it).apply()
        }

    @Synchronized fun clear(context: Context) {
        preferences(context).edit().remove(BINDING).remove(SEEN).apply()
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
}
