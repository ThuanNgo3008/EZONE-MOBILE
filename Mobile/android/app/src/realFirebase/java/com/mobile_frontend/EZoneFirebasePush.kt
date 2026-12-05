package com.mobile_frontend

import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.perf.FirebasePerformance

internal object EZoneFirebasePush {
    fun token(onComplete: (String?) -> Unit) {
        FirebaseMessaging.getInstance().token.addOnCompleteListener {
            onComplete(if (it.isSuccessful) it.result else null)
        }
    }

    // Fixed metric names only. Never attach URLs, room IDs or authentication data.
    fun startTrace(name: String): (() -> Unit) {
        val trace = FirebasePerformance.getInstance().newTrace(name)
        trace.start()
        return { trace.stop() }
    }
}
