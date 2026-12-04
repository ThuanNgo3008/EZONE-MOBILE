package com.mobile_frontend

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import java.util.UUID

internal object EZoneNotificationState {
    const val OPEN_ROOM = "com.mobile_frontend.OPEN_CHAT_NOTIFICATION"
    const val BINDING = "binding"
    const val ROOM = "roomId"
    @Volatile var foreground = false
    private val roomPattern = Regex("[A-Za-z0-9_-]{1,200}")

    private fun preferences(context: Context) =
        context.getSharedPreferences("ezone.push.private", Context.MODE_PRIVATE)

    @Synchronized fun prepare(context: Context): String =
        preferences(context).getString(BINDING, null) ?: UUID.randomUUID().toString().also {
            preferences(context).edit().putString(BINDING, it).apply()
        }

    @Synchronized fun clear(context: Context) {
        preferences(context).edit().remove(BINDING).apply()
        context.getSystemService(NotificationManager::class.java).cancelAll()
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
