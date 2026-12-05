package com.mobile_frontend

import android.app.Application
import android.util.Log
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.common.build.ReactBuildConfig
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import java.net.URL
import javax.net.ssl.HttpsURLConnection

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      useDevSupport = ReactBuildConfig.DEBUG && !BuildConfig.EZONE_FIREBASE_LOCAL_HTTPS,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
          add(SecureSharingPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    if (BuildConfig.DEBUG && BuildConfig.EZONE_FIREBASE_LOCAL_HTTPS) {
      Thread({
        try {
          val connection = URL(BuildConfig.EZONE_BACKEND + "/healthz").openConnection() as HttpsURLConnection
          try {
            connection.connectTimeout = 3000
            connection.readTimeout = 3000
            connection.instanceFollowRedirects = false
            Log.i("EZoneCloudDemo", "Device HTTPS health response: ${connection.responseCode}")
          } finally {
            connection.disconnect()
          }
        } catch (error: Exception) {
          Log.w("EZoneCloudDemo", "Device HTTPS health failed: ${error.javaClass.simpleName}")
        }
      }, "EZoneCloudDemoHealth").start()
    }
  }
}
