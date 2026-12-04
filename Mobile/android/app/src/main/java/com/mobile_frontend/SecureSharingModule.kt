package com.mobile_frontend

import android.Manifest
import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.widget.MediaController
import android.widget.VideoView
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.common.LifecycleState
import com.facebook.react.ReactPackage
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class SecureSharingModule(private val ctx: ReactApplicationContext): ReactContextBaseJavaModule(ctx), LifecycleEventListener {
    private val jobs=ConcurrentHashMap<String,HttpURLConnection>()
    private val executor=Executors.newFixedThreadPool(2)
    private val main = Handler(Looper.getMainLooper())
    private var cancelLocation: (() -> Unit)? = null
    private var viewer: Dialog? = null
    private data class Capture(val promise: Promise, val profile: Boolean)
    private var pendingCapture: Capture? = null
    private val captureListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, request: Int, result: Int, data: Intent?) {
            if (request != PHOTO_REQUEST) return
            val capture = pendingCapture
            pendingCapture = null
            val file = data?.data?.let(::captureFile)
            if (capture == null) {
                file?.delete()
                return
            }
            if (result != Activity.RESULT_OK || file == null) {
                file?.delete()
                when {
                    result == Activity.RESULT_CANCELED -> capture.promise.resolve(null)
                    data?.getStringExtra("error") == "permission" -> capture.promise.reject("sharing_permission", "Camera permission required")
                    else -> capture.promise.reject("sharing_camera", "Camera unavailable")
                }
                return
            }
            try {
                val uri = Uri.fromFile(file).toString()
                val asset = Arguments.createMap().apply {
                    putString("uri", uri)
                    putString("type", "image/jpeg")
                    putString("facing", if (data?.getBooleanExtra("front", false) == true) "front" else "back")
                    if (capture.profile) {
                        require(file.length() in 1..250_000L)
                        putString("base64", Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
                    }
                }
                capture.promise.resolve(asset)
            } catch (_: Exception) {
                file.delete()
                capture.promise.reject("sharing_file", "Image unavailable")
            } finally {
                if (capture.profile) file.delete()
            }
        }
    }

    init {
        ctx.addLifecycleEventListener(this)
        ctx.addActivityEventListener(captureListener)
        ctx.cacheDir.listFiles()?.filter { it.isFile && (it.name.startsWith("ezone-share-") ||
            it.name.startsWith("ezone-capture-")) }?.forEach { it.delete() }
    }

    private fun captureFile(uri: Uri): File? = try {
        File(uri.path ?: "").canonicalFile.takeIf {
            uri.scheme == "file" && it.parentFile == ctx.cacheDir.canonicalFile &&
                it.name.startsWith("ezone-capture-") && it.extension == "jpg"
        }
    } catch (_: Exception) { null }

    @Suppress("DEPRECATION")
    @ReactMethod
    fun capturePhoto(front: Boolean, profile: Boolean, labels: ReadableMap, promise: Promise) {
        main.post {
            val activity = ctx.currentActivity
            if (pendingCapture != null || activity == null || activity.isFinishing ||
                ctx.lifecycleState != LifecycleState.RESUMED) {
                promise.reject("sharing_camera", "Camera unavailable")
                return@post
            }
            val intent = Intent(activity, PhotoCaptureActivity::class.java)
                .putExtra("front", front).putExtra("profile", profile)
            listOf("capture", "close", "switchCamera", "loading").forEach { name ->
                if (labels.hasKey(name)) intent.putExtra("label_"+name, labels.getString(name))
            }
            pendingCapture = Capture(promise, profile)
            try { activity.startActivityForResult(intent, PHOTO_REQUEST) }
            catch (_: Exception) {
                pendingCapture = null
                promise.reject("sharing_camera", "Camera unavailable")
            }
        }
    }

    @ReactMethod fun releaseCapture(uri: String) { captureFile(Uri.parse(uri))?.delete() }

    private companion object { const val PHOTO_REQUEST = 4817 }
    override fun getName()="SecureSharing"
    private fun cache(uri:String):File {val f=File(Uri.parse(uri).path?:"").canonicalFile;require(f.parentFile==ctx.cacheDir.canonicalFile&&f.name.startsWith("ezone-share-"));return f}
    @ReactMethod fun addListener(name:String){}
    @ReactMethod fun removeListeners(count:Int){}
    @ReactMethod fun prepare(uri:String,kind:String,mime:String,p:Promise){executor.execute{var out:File?=null;try{
        require(kind=="Image"||kind=="Video");val input=Uri.parse(uri);require(input.scheme=="content"||input.scheme=="file")
        val limit = (if (kind == "Image") 8L else 24L) * 1024 * 1024
        val targetFile=File(ctx.cacheDir,"ezone-share-"+UUID.randomUUID()+(if (kind=="Video") ".mp4" else ".bin"));out=targetFile
        ctx.contentResolver.openInputStream(input).use { stream->requireNotNull(stream);targetFile.outputStream().use { target->val buffer=ByteArray(65536);var total=0L;while(true){val n=stream.read(buffer);if(n<0)break;total+=n;require(total<=limit);target.write(buffer,0,n)}}}
        var media = targetFile
        var detectedMime = mime
        val dimensions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        if (kind == "Image") {
            BitmapFactory.decodeFile(targetFile.absolutePath, dimensions)
            detectedMime = dimensions.outMimeType ?: error("Unsupported image")
            val extension = when(detectedMime) { "image/jpeg" -> ".jpg"; "image/png" -> ".png"; else -> error("Unsupported image") }
            require(dimensions.outWidth in 1..4096 && dimensions.outHeight in 1..4096 && dimensions.outWidth.toLong() * dimensions.outHeight <= 16_000_000)
            media = File(ctx.cacheDir, targetFile.nameWithoutExtension + extension)
            require(targetFile.renameTo(media))
            out = media
        }
        var duration=0.0
        if(kind=="Video"){val info=MediaMetadataRetriever();try{info.setDataSource(targetFile.absolutePath);duration=(info.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()?:0.0)/1000.0;require(duration>0&&duration<=30)}finally{info.release()}}
        if(input.scheme=="file"){val original=File(input.path?:"").canonicalFile;if(original.parentFile==ctx.cacheDir.canonicalFile&&original.name.startsWith("rn_image_picker_lib_temp"))original.delete()}
        p.resolve(Arguments.createMap().apply{putString("uri",Uri.fromFile(media).toString());putString("kind",kind);putString("mime",detectedMime);putDouble("bytes",media.length().toDouble());putDouble("duration",duration);putInt("width",dimensions.outWidth);putInt("height",dimensions.outHeight)})
    }catch(e:Exception){out?.delete();p.reject("sharing_file","Cannot prepare this media")}}}
    @ReactMethod fun transfer(url:String,token:String,uri:String,operation:String,upload:Boolean,p:Promise){executor.execute{var saved:File?=null;var connection:HttpURLConnection?=null;try{
        val endpoint=URL(url);require(endpoint.protocol=="https" || endpoint.protocol=="http"&&endpoint.host in listOf("127.0.0.1","10.0.2.2"));require(endpoint.userInfo==null)
        val c=endpoint.openConnection() as HttpURLConnection;connection=c;c.instanceFollowRedirects=false;c.connectTimeout=15000;c.readTimeout=60000;c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Cache-Control","no-store");jobs[operation]=c
        if(upload){val f=cache(uri);require(f.length()<=24L*1024*1024);c.requestMethod="PUT";c.doOutput=true;c.setRequestProperty("Content-Type","application/octet-stream");c.setFixedLengthStreamingMode(f.length());f.inputStream().use{input->c.outputStream.use{output->val b=ByteArray(65536);var total=0L;while(true){val n=input.read(b);if(n<0)break;output.write(b,0,n);total+=n;ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("sharingProgress",Arguments.createMap().apply{putString("operation",operation);putDouble("progress",total.toDouble()/f.length())})}}}}
        val status=c.responseCode
        if(status!=200){
            val text = c.errorStream?.bufferedReader()?.use { reader ->
                val buffer = CharArray(1024)
                var count = 0
                while (count < buffer.size) {
                    val read = reader.read(buffer, count, buffer.size - count)
                    if (read <= 0) break
                    count += read
                }
                if (count < buffer.size) String(buffer, 0, count) else null
            }
            p.resolve(Arguments.createMap().apply{putInt("status",status);if(text!=null)putString("text",text)})
            return@execute
        }
        if(upload){val text=c.inputStream.bufferedReader().use{it.readText()};require(text.length<4096);p.resolve(Arguments.createMap().apply{putInt("status",status);putString("text",text)})}
        else{val downloaded=File(ctx.cacheDir,"ezone-share-"+UUID.randomUUID()+".bin");saved=downloaded;c.inputStream.use{input->downloaded.outputStream().use{output->val b=ByteArray(65536);var total=0L;while(true){val n=input.read(b);if(n<0)break;total+=n;require(total<=24L*1024*1024);output.write(b,0,n)}}};p.resolve(Arguments.createMap().apply{putInt("status",status);putString("uri",Uri.fromFile(downloaded).toString())})}
    }catch(e:Exception){saved?.delete();p.reject("sharing_network","Media transfer unavailable")}finally{jobs.remove(operation);connection?.disconnect()}}}
    @ReactMethod fun cancel(operation:String){jobs.remove(operation)?.disconnect()}
    @ReactMethod fun locationServicesEnabled(p:Promise) {
        val manager = ctx.getSystemService(android.content.Context.LOCATION_SERVICE) as LocationManager
        p.resolve(if (android.os.Build.VERSION.SDK_INT >= 28) manager.isLocationEnabled else
            manager.isProviderEnabled(LocationManager.GPS_PROVIDER) || manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER))
    }
    @ReactMethod fun stopLocation() { main.post { cancelLocation?.invoke() } }
    @ReactMethod fun closeViewer(){Handler(Looper.getMainLooper()).post{viewer?.dismiss();viewer=null}}
    @ReactMethod fun release(uri:String){try{cache(uri).delete()}catch(_:Exception){}}
    @ReactMethod fun clear(){jobs.values.forEach{it.disconnect()};jobs.clear();stopLocation();Handler(Looper.getMainLooper()).post{viewer?.dismiss();viewer=null};ctx.cacheDir.listFiles()?.filter{it.isFile && (it.name.startsWith("ezone-share-") || it.name.startsWith("ezone-capture-"))}?.forEach{it.delete()}}
    @ReactMethod fun play(uri:String,p:Promise){Handler(Looper.getMainLooper()).post{try{val file=cache(uri);val activity=ctx.currentActivity;require(activity!=null&&activity.hasWindowFocus());val dialog=Dialog(activity,android.R.style.Theme_Black_NoTitleBar_Fullscreen);val video=VideoView(activity);val controller=MediaController(activity);controller.setAnchorView(video);video.setMediaController(controller);video.setVideoURI(Uri.fromFile(file));var failed=false;video.setOnPreparedListener{video.start()};video.setOnErrorListener{_,_,_->failed=true;dialog.dismiss();p.reject("sharing_playback","Playback unavailable");true};dialog.setContentView(video);dialog.setOnDismissListener{video.stopPlayback();viewer=null;if(!failed)p.resolve(true)};viewer=dialog;dialog.show()}catch(e:Exception){p.reject("sharing_playback","Playback unavailable")}}}
    @ReactMethod
    fun currentLocation(promise: Promise) {
        main.post {
            cancelLocation?.invoke()
            val manager = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val precise = ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            val coarse = ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (!precise && !coarse) {
                promise.reject("sharing_permission", "Location permission required")
                return@post
            }
            if (ctx.currentActivity == null || ctx.lifecycleState != LifecycleState.RESUMED) {
                promise.reject("location_unavailable", "Location unavailable")
                return@post
            }
            val provider = when {
                precise && manager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
                manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
                else -> {
                    promise.reject("location_unavailable", "Location unavailable")
                    return@post
                }
            }
            val requestedAt = SystemClock.elapsedRealtimeNanos()
            var complete = false
            lateinit var listener: LocationListener
            lateinit var timeout: Runnable
            fun finish(fix: Location?) {
                if (complete) return
                complete = true
                main.removeCallbacks(timeout)
                manager.removeUpdates(listener)
                cancelLocation = null
                if (fix == null) {
                    promise.reject("location_unavailable", "Start a new location request")
                } else {
                    promise.resolve(Arguments.createMap().apply {
                        putDouble("latitude", fix.latitude)
                        putDouble("longitude", fix.longitude)
                        putDouble("accuracy", fix.accuracy.toDouble())
                        putDouble("capturedAt", fix.time.toDouble())
                        @Suppress("DEPRECATION")
                        putBoolean("simulated", fix.isFromMockProvider)
                    })
                }
            }
            listener = LocationListener { fix ->
                val now = SystemClock.elapsedRealtimeNanos()
                val wallAge = System.currentTimeMillis() - fix.time
                if (ctx.lifecycleState != LifecycleState.RESUMED || ctx.currentActivity == null) {
                    finish(null)
                } else if (fix.elapsedRealtimeNanos in requestedAt..now &&
                    wallAge in -2000..10000 && fix.latitude in -90.0..90.0 &&
                    fix.longitude in -180.0..180.0 && fix.hasAccuracy() && fix.accuracy in 0.1f..10000f) {
                    finish(fix)
                }
            }
            timeout = Runnable { finish(null) }
            cancelLocation = { finish(null) }
            main.postDelayed(timeout, 12000)
            try {
                // Listen for a new fix. Even a recent cache may predate a GPS change.
                manager.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper())
            } catch (_: SecurityException) { finish(null) }
            catch (_: IllegalArgumentException) { finish(null) }
        }
    }
    override fun onHostPause() { stopLocation(); viewer?.dismiss(); viewer = null }
    override fun onHostResume(){}
    override fun onHostDestroy(){clear()}
    override fun invalidate() {
        clear()
        ctx.removeActivityEventListener(captureListener)
        ctx.removeLifecycleEventListener(this)
        main.post {
            pendingCapture?.promise?.resolve(null)
            pendingCapture = null
        }
        executor.shutdownNow()
        super.invalidate()
    }
}
class SecureSharingPackage:ReactPackage {
 override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(SecureSharingModule(context), EZoneEnvironmentModule(context), CallAudioModule(context))
 override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<*,*>> = emptyList()
}


