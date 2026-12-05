package com.mobile_frontend

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageFormat
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.media.ImageReader
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Size
import android.view.Gravity
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/** Owns the camera only while this private activity is resumed. A still is a local draft. */
class PhotoCaptureActivity : Activity(), SurfaceHolder.Callback {
    private val main = Handler(Looper.getMainLooper())
    private val imageThread = HandlerThread("EZonePhoto")
    private lateinit var root: FrameLayout
    private lateinit var preview: SurfaceView
    private lateinit var shutter: View
    private lateinit var rotate: View
    private lateinit var notice: TextView
    private lateinit var manager: CameraManager
    private var device: CameraDevice? = null
    private var session: CameraCaptureSession? = null
    private var reader: ImageReader? = null
    private var cameras = emptyList<String>()
    private var cameraIndex = 0
    private var generation = 0
    private var resumed = false
    private var opening = false
    private var taking = false
    private var orientation = 0
    private var front = false
    private var previewSize: Size? = null
    private var previewNote: Runnable? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            fail("permission")
            return
        }
        manager = getSystemService(Context.CAMERA_SERVICE) as CameraManager
        cameras = try {
            manager.cameraIdList.filter {
                manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) in
                    listOf(CameraCharacteristics.LENS_FACING_FRONT, CameraCharacteristics.LENS_FACING_BACK)
            }.distinctBy { manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) }
        } catch (_: Exception) { emptyList() }
        if (cameras.isEmpty()) { fail("unavailable"); return }
        val preferred = if (intent.getBooleanExtra("front", false)) CameraCharacteristics.LENS_FACING_FRONT
            else CameraCharacteristics.LENS_FACING_BACK
        cameraIndex = (state?.getInt("cameraIndex") ?: cameras.indexOfFirst {
            manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == preferred
        }).coerceIn(cameras.indices)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }

        imageThread.start()
        root = FrameLayout(this).apply { setBackgroundColor(Color.rgb(26, 22, 36)); clipChildren = true }
        preview = SurfaceView(this).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            holder.addCallback(this@PhotoCaptureActivity)
        }
        root.addView(preview, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
        val overlay = FrameLayout(this)
        val close = control("close", 48) { finish() }
        rotate = control("switchCamera", 48) { switchCamera() }
        shutter = control("capture", 72) { takePhoto() }
        rotate.visibility = if (cameras.size > 1) View.VISIBLE else View.GONE
        notice = TextView(this).apply {
            text = label("loading")
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        overlay.addView(notice, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER))
        overlay.addView(close, position(48, Gravity.TOP or Gravity.START, 16, 12))
        overlay.addView(shutter, position(72, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL, 0, 24))
        overlay.addView(rotate, position(48, Gravity.BOTTOM or Gravity.END, 20, 36))
        root.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        ViewCompat.setOnApplyWindowInsetsListener(overlay) { view, windowInsets ->
            val padding = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(padding.left, padding.top, padding.right, padding.bottom)
            windowInsets
        }
        root.addOnLayoutChangeListener { _, l, t, r, b, pl, pt, pr, pb ->
            if (r-l != pr-pl || b-t != pb-pt) resizePreview()
        }
        setContentView(root)
        updateControls(false)
    }

    private fun label(key: String) = intent.getStringExtra("label_"+key) ?: key
    private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()

    private fun position(size: Int, gravity: Int, side: Int, vertical: Int) =
        FrameLayout.LayoutParams(dp(size), dp(size), gravity).apply {
            marginStart = dp(side); marginEnd = dp(side)
            if (gravity and Gravity.VERTICAL_GRAVITY_MASK == Gravity.TOP) topMargin = dp(vertical)
            else bottomMargin = dp(vertical)
        }

    private fun control(key: String, size: Int, action: () -> Unit) =
        object : View(this) {
            private val ink = Paint(Paint.ANTI_ALIAS_FLAG)
            override fun onDraw(canvas: Canvas) {
                super.onDraw(canvas)
                val ratio = width / size.toFloat()
                canvas.save()
                canvas.scale(ratio, ratio)
                ink.color = Color.WHITE
                ink.strokeCap = Paint.Cap.ROUND
                ink.strokeWidth = 2.4f
                ink.style = Paint.Style.STROKE
                when (key) {
                    "capture" -> {
                        canvas.drawCircle(36f, 36f, 33f, ink)
                        ink.style = Paint.Style.FILL
                        canvas.drawCircle(36f, 36f, 27f, ink)
                    }
                    "close" -> {
                        canvas.drawLine(17f, 17f, 31f, 31f, ink)
                        canvas.drawLine(17f, 31f, 31f, 17f, ink)
                    }
                    else -> {
                        val circle = RectF(15f, 15f, 33f, 33f)
                        canvas.drawArc(circle, 212f, 145f, false, ink)
                        canvas.drawArc(circle, 32f, 145f, false, ink)
                        canvas.drawLine(36f, 22f, 32f, 25f, ink)
                        canvas.drawLine(32f, 25f, 29f, 21f, ink)
                        canvas.drawLine(12f, 26f, 16f, 23f, ink)
                        canvas.drawLine(16f, 23f, 19f, 27f, ink)
                    }
                }
                canvas.restore()
            }
            override fun getAccessibilityClassName() = "android.widget.Button"
        }.apply {
            contentDescription = label(key)
            isFocusable = true
            background = RippleDrawable(ColorStateList.valueOf(0x55FFFFFF), GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(if (key == "capture") 0x356546C4 else 0xCC211832.toInt())
            }, null)
            setOnClickListener { action() }
        }

    private fun updateControls(ready: Boolean) {
        shutter.isEnabled = ready
        shutter.alpha = if (ready) 1f else 0.5f
        rotate.isEnabled = ready
        rotate.alpha = if (ready) 1f else 0.5f
        notice.visibility = if (ready || taking) View.GONE else View.VISIBLE
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        if (::preview.isInitialized && preview.holder.surface.isValid) openCamera()
    }
    override fun onPause() {
        resumed = false
        closeCamera()
        super.onPause()
    }
    override fun onDestroy() {
        if (imageThread.isAlive) imageThread.quitSafely()
        super.onDestroy()
    }
    override fun onSaveInstanceState(outState: Bundle) {
        outState.putInt("cameraIndex", cameraIndex)
        super.onSaveInstanceState(outState)
    }

    override fun surfaceCreated(holder: SurfaceHolder) { if (resumed) openCamera() }
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit
    override fun surfaceDestroyed(holder: SurfaceHolder) { closeCamera() }

    private fun closeCamera() {
        generation++
        opening = false
        taking = false
        previewNote?.let { main.removeCallbacks(it) }
        previewNote = null
        session?.close(); session = null
        device?.close(); device = null
        reader?.close(); reader = null
    }
    private fun switchCamera() {
        if (taking || opening || cameras.size < 2) return
        closeCamera()
        cameraIndex = (cameraIndex + 1) % cameras.size
        openCamera()
    }
    private fun fail(reason: String = "unavailable") {
        setResult(RESULT_FIRST_USER, Intent().putExtra("error", reason))
        finish()
    }

    @Suppress("DEPRECATION")
    private fun displayRotation() = when (windowManager.defaultDisplay.rotation) {
        Surface.ROTATION_90 -> 90
        Surface.ROTATION_180 -> 180
        Surface.ROTATION_270 -> 270
        else -> 0
    }

    private fun resizePreview() {
        val size = previewSize ?: return
        if (root.width == 0 || root.height == 0) return
        val relative = (orientation - displayRotation() + 360) % 360
        val width = if (relative % 180 == 0) size.width else size.height
        val height = if (relative % 180 == 0) size.height else size.width
        val scale = max(root.width.toFloat()/width, root.height.toFloat()/height)
        val w = (width * scale).roundToInt()
        val h = (height * scale).roundToInt()
        if (preview.layoutParams.width != w || preview.layoutParams.height != h)
            preview.layoutParams = FrameLayout.LayoutParams(w, h, Gravity.CENTER)
    }

    @SuppressLint("MissingPermission")
    private fun openCamera() {
        if (opening || device != null || !resumed || isFinishing || !preview.holder.surface.isValid) return
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            fail("permission"); return
        }
        opening = true
        updateControls(false)
        val owner = ++generation
        val id = cameras[cameraIndex]
        try {
            val features = manager.getCameraCharacteristics(id)
            val outputs = checkNotNull(features.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP))
            orientation = features.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 0
            front = features.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_FRONT
            val profile = intent.getBooleanExtra("profile", false)
            val maximum = if (profile) 640 else 2048
            val jpeg = checkNotNull(outputs.getOutputSizes(ImageFormat.JPEG)
                .filter { max(it.width, it.height) <= maximum }
                .maxByOrNull { it.width * it.height })
            val aspect = jpeg.width.toDouble() / jpeg.height
            val size = checkNotNull(outputs.getOutputSizes(SurfaceHolder::class.java)
                .filter { max(it.width, it.height) <= 1920 }
                .minWithOrNull(compareBy<Size> { abs(it.width.toDouble()/it.height - aspect) }
                    .thenByDescending { it.width * it.height }))
            previewSize = size
            preview.holder.setFixedSize(size.width, size.height)
            resizePreview()
            val images = ImageReader.newInstance(jpeg.width, jpeg.height, ImageFormat.JPEG, 2)
            reader = images
            images.setOnImageAvailableListener({ source ->
                var file: File? = null
                try {
                    source.acquireLatestImage()?.use { image ->
                        val buffer = image.planes[0].buffer
                        require(buffer.remaining() in 1..8*1024*1024)
                        val draft = File.createTempFile("ezone-capture-", ".jpg", cacheDir)
                        file = draft
                        draft.outputStream().use { stream ->
                            val bytes = ByteArray(buffer.remaining())
                            buffer.get(bytes)
                            stream.write(bytes)
                        }
                    }
                    main.post {
                        val draft = file
                        if (owner != generation || !taking || isFinishing || !resumed) draft?.delete()
                        else if (draft == null) fail()
                        else {
                            setResult(RESULT_OK, Intent().setData(Uri.fromFile(draft)).putExtra("front", front))
                            finish()
                        }
                    }
                } catch (_: Exception) {
                    file?.delete()
                    main.post { if (owner == generation && resumed) fail() }
                }
            }, Handler(imageThread.looper))
            watch(owner)
            manager.openCamera(id, object : CameraDevice.StateCallback() {
                override fun onOpened(camera: CameraDevice) {
                    if (owner != generation || !resumed || isFinishing) { camera.close(); return }
                    device = camera
                    configure(camera, images, owner)
                }
                override fun onDisconnected(camera: CameraDevice) {
                    camera.close()
                    if (owner == generation) fail()
                }
                override fun onError(camera: CameraDevice, error: Int) = onDisconnected(camera)
            }, main)
        } catch (_: Exception) { fail() }
    }

    @Suppress("DEPRECATION")
    private fun configure(camera: CameraDevice, images: ImageReader, owner: Int) {
        val surface = preview.holder.surface
        try {
            camera.createCaptureSession(listOf(surface, images.surface), object : CameraCaptureSession.StateCallback() {
                override fun onConfigured(value: CameraCaptureSession) {
                    if (owner != generation || !resumed || isFinishing) { value.close(); return }
                    session = value
                    try {
                        val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply { addTarget(surface) }
                        value.setRepeatingRequest(request.build(), null, main)
                        opening = false
                        previewNote?.let { main.removeCallbacks(it) }
                        updateControls(true)
                    } catch (_: Exception) { fail() }
                }
                override fun onConfigureFailed(value: CameraCaptureSession) {
                    value.close()
                    if (owner == generation) fail()
                }
            }, main)
        } catch (_: Exception) { fail() }
    }

    private fun watch(owner: Int) {
        previewNote?.let { main.removeCallbacks(it) }
        previewNote = Runnable { if (generation == owner && resumed && !isFinishing) fail() }
            .also { main.postDelayed(it, 8000) }
    }

    private fun takePhoto() {
        val camera = device ?: return
        val active = session ?: return
        val output = reader ?: return
        if (!resumed || taking || opening) return
        taking = true
        updateControls(false)
        try {
            val rotation = displayRotation()
            val jpegOrientation = (orientation + if (front) rotation else -rotation) % 360
            val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE).apply {
                addTarget(output.surface)
                set(CaptureRequest.JPEG_ORIENTATION, (jpegOrientation + 360) % 360)
                set(CaptureRequest.JPEG_QUALITY, if (intent.getBooleanExtra("profile", false)) 72.toByte() else 92.toByte())
            }
            active.capture(request.build(), null, main)
            watch(generation)
        } catch (_: Exception) { fail() }
    }
}
