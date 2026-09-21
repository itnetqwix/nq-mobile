package expo.modules.netqwixmeeting

import android.app.Activity
import android.app.PictureInPictureParams
import android.os.Build
import android.util.Rational
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NetQwixMeetingModule : Module() {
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

    // MediaProjection foreground capture ships next; JS falls back to view-shot.
    // Throw-only lambdas infer Nothing and break Expo AsyncFunction reified types —
    // keep an unreachable typed value so Kotlin compiles to Unit / String.
    Function("isNativeLessonRecordAvailable") {
      false
    }

    AsyncFunction("startNativeLessonRecord") { _: Double, _: Double, _: Double, _: Double ->
      throw IllegalStateException("Native lesson record not available on Android yet")
      @Suppress("UNREACHABLE_CODE")
      Unit
    }

    AsyncFunction("stopNativeLessonRecord") {
      throw IllegalStateException("Native lesson record not available on Android yet")
      @Suppress("UNREACHABLE_CODE")
      ""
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

    AsyncFunction("composeLessonRecording") { framePaths: List<String>, audioPath: String?, frameDurationMs: Double, bitrate: Double? ->
      val bitrateInt = bitrate?.takeIf { it > 0 }?.toInt()
      LessonRecordingComposer.compose(
        framePaths = framePaths,
        audioPath = audioPath,
        frameDurationMs = frameDurationMs.toInt(),
        bitrate = bitrateInt
      )
    }
  }
}
