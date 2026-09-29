package expo.modules.netqwixmeeting

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.annotation.RequiresApi

/** Parameters + one-shot start callback handed from the module to the service. */
object LessonRecordSession {
  data class Params(val width: Int, val height: Int, val bitrate: Int, val fps: Int)

  @Volatile var pendingParams: Params? = null
  @Volatile var startCallback: ((Throwable?) -> Unit)? = null

  private val lock = Object()
  private var recorder: NativeLessonScreenRecorder? = null
  /** File finalized when the user stopped capture from the system UI. */
  private var systemStoppedFile: String? = null

  @RequiresApi(Build.VERSION_CODES.Q)
  fun attach(r: NativeLessonScreenRecorder) = synchronized(lock) {
    recorder = r
    systemStoppedFile = null
  }

  /** Idempotent: returns the MP4 URI even if the system already ended capture. */
  @RequiresApi(Build.VERSION_CODES.Q)
  fun stop(context: Context): String = synchronized(lock) {
    val r = recorder
    recorder = null
    try {
      if (r != null) return@synchronized "file://" + r.stop().absolutePath
      systemStoppedFile?.also { systemStoppedFile = null }
        ?: throw IllegalStateException("No recording captured")
    } finally {
      context.stopService(Intent(context, LessonRecordService::class.java))
    }
  }

  @RequiresApi(Build.VERSION_CODES.Q)
  fun onSystemStop(context: Context) {
    Thread {
      synchronized(lock) {
        val r = recorder ?: return@synchronized
        recorder = null
        systemStoppedFile = try {
          "file://" + r.stop().absolutePath
        } catch (t: Throwable) {
          null
        }
        context.stopService(Intent(context, LessonRecordService::class.java))
      }
    }.start()
  }

  val isRecording: Boolean get() = synchronized(lock) { recorder != null }
}

class LessonRecordService : Service() {
  companion object {
    const val EXTRA_RESULT_CODE = "resultCode"
    const val EXTRA_DATA = "data"
    private const val CHANNEL_ID = "nq_lesson_record"
    private const val NOTIFICATION_ID = 7341
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val callback = LessonRecordSession.startCallback
    LessonRecordSession.startCallback = null
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      callback?.invoke(IllegalStateException("Requires Android 10+"))
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      // Android 14: the mediaProjection foreground service must be running
      // before getMediaProjection() is called.
      startForeground(
        NOTIFICATION_ID,
        buildNotification(),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
      )
      val resultCode = intent?.getIntExtra(EXTRA_RESULT_CODE, 0) ?: 0
      @Suppress("DEPRECATION")
      val data: Intent = intent?.getParcelableExtra(EXTRA_DATA)
        ?: throw IllegalStateException("Missing screen capture consent")
      val params = LessonRecordSession.pendingParams
        ?: throw IllegalStateException("Missing recording parameters")
      val mpm = getSystemService(MediaProjectionManager::class.java)
      val projection = mpm.getMediaProjection(resultCode, data)
        ?: throw IllegalStateException("Screen capture was not granted")
      val recorder = NativeLessonScreenRecorder(
        context = applicationContext,
        projection = projection,
        requestedWidth = params.width,
        requestedHeight = params.height,
        bitrate = params.bitrate,
        fps = params.fps,
        onSystemStop = { LessonRecordSession.onSystemStop(applicationContext) },
      )
      recorder.start()
      LessonRecordSession.attach(recorder)
      callback?.invoke(null)
    } catch (t: Throwable) {
      Log.w("NQLessonRecorder", "start failed", t)
      callback?.invoke(t)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  private fun buildNotification(): Notification {
    val nm = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Lesson recording", NotificationManager.IMPORTANCE_LOW)
      )
    }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    return builder
      .setContentTitle("Recording lesson")
      .setContentText("Saving to your private locker")
      .setSmallIcon(applicationInfo.icon)
      .setOngoing(true)
      .build()
  }
}
