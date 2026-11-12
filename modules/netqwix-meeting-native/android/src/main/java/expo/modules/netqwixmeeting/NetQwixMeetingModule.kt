package expo.modules.netqwixmeeting

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.util.Rational
import android.view.WindowManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val SCREEN_CAPTURE_REQUEST = 0x4E51

class NetQwixMeetingModule : Module() {
  private var pendingStartPromise: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("NetQwixMeeting")

    Events("onScreenCaptureChanged")

    // FLAG_SECURE blocks OS/third-party screen recorders. JS clears it briefly for
    // in-app game-plan screenshots and for the duration of Plus+ in-app Record
    // (view-shot needs pixels).
    Function("isScreenCaptured") {
      false
    }

    Function("setLessonCaptureSecure") { enabled: Boolean ->
      val activity: Activity = appContext.currentActivity ?: return@Function
      activity.runOnUiThread {
        if (enabled) {
          activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        } else {
          activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
      }
    }

    Function("isPipSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
    }

    // MediaProjection needs Android 10+ for playback (partner voice) capture;
    // older devices fall back to JS view-shot frames.
    Function("isNativeLessonRecordAvailable") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    }

    AsyncFunction("startNativeLessonRecord") { width: Double, height: Double, bitrate: Double, fps: Double, promise: Promise ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        promise.reject("E_UNSUPPORTED", "Requires Android 10+", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "No activity available", null)
        return@AsyncFunction
      }
      if (LessonRecordSession.isRecording) {
        try { LessonRecordSession.stop(activity.applicationContext) } catch (_: Throwable) {}
      }
      pendingStartPromise?.reject("E_SUPERSEDED", "Recording start superseded", null)
      pendingStartPromise = promise
      LessonRecordSession.pendingParams = LessonRecordSession.Params(
        width = width.toInt(),
        height = height.toInt(),
        bitrate = bitrate.toInt(),
        fps = fps.toInt().coerceIn(10, 30),
      )
      val mpm = activity.getSystemService(MediaProjectionManager::class.java)
      activity.runOnUiThread {
        activity.startActivityForResult(mpm.createScreenCaptureIntent(), SCREEN_CAPTURE_REQUEST)
      }
    }

    AsyncFunction("stopNativeLessonRecord") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        throw IllegalStateException("Requires Android 10+")
      }
      val ctx = appContext.reactContext?.applicationContext
        ?: throw IllegalStateException("No context")
      LessonRecordSession.stop(ctx)
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != SCREEN_CAPTURE_REQUEST) return@OnActivityResult
      val promise = pendingStartPromise ?: return@OnActivityResult
      pendingStartPromise = null
      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null) {
        promise.reject("E_CONSENT", "Screen recording permission was declined", null)
        return@OnActivityResult
      }
      val ctx = appContext.reactContext?.applicationContext
      if (ctx == null) {
        promise.reject("E_NO_CONTEXT", "No context", null)
        return@OnActivityResult
      }
      LessonRecordSession.startCallback = { err ->
        if (err == null) promise.resolve(null)
        else promise.reject("E_START", err.message ?: "Could not start recording", err)
      }
      val intent = Intent(ctx, LessonRecordService::class.java)
        .putExtra(LessonRecordService.EXTRA_RESULT_CODE, payload.resultCode)
        .putExtra(LessonRecordService.EXTRA_DATA, data)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        ctx.startForegroundService(intent)
      } else {
        ctx.startService(intent)
      }
    }

    AsyncFunction("enterPipMode") { width: Double, height: Double ->
      val activity: Activity = appContext.currentActivity
        ?: throw IllegalStateException("No activity available for PiP")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val w = width.toInt().coerceAtLeast(1)
        val h = height.toInt().coerceAtLeast(1)
        val params = PictureInPictureParams.Builder()
          .setAspectRatio(Rational(w, h))
          .build()
        activity.enterPictureInPictureMode(params)
      }
    }

    AsyncFunction("exitPipMode") {
      // User expands PiP to return; no explicit Android API required here.
    }

    AsyncFunction("lessonRecordingFileHasAudio") { uri: String ->
      val path = uri.removePrefix("file://")
      val extractor = android.media.MediaExtractor()
      try {
        extractor.setDataSource(path)
        for (i in 0 until extractor.trackCount) {
          val format = extractor.getTrackFormat(i)
          val mime = format.getString(android.media.MediaFormat.KEY_MIME) ?: continue
          if (mime.startsWith("audio/")) {
            return@AsyncFunction true
          }
        }
        false
      } finally {
        extractor.release()
      }
    }

    AsyncFunction("composeLessonRecording") { framePaths: List<String>, audioPath: String?, frameDurationMs: Double, bitrate: Double?, frameTimestampsMs: List<Double>? ->
      val bitrateInt = bitrate?.takeIf { it > 0 }?.toInt()
      LessonRecordingComposer.compose(
        framePaths = framePaths,
        audioPath = audioPath,
        frameDurationMs = frameDurationMs.toInt(),
        bitrate = bitrateInt,
        frameTimestampsMs = frameTimestampsMs
      )
    }
  }
}
