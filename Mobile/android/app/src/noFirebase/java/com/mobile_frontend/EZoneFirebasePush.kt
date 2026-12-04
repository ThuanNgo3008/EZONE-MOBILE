package com.mobile_frontend

internal object EZoneFirebasePush {
    fun token(onComplete: (String?) -> Unit) = onComplete(null)
    fun startTrace(name: String): (() -> Unit)? = null
}
