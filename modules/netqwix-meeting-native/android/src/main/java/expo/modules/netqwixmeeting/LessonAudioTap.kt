package expo.modules.netqwixmeeting

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.os.SystemClock
import java.nio.ByteBuffer
import java.nio.ByteOrder
import livekit.org.webrtc.audio.AudioDeviceModule
import livekit.org.webrtc.audio.JavaAudioDeviceModule

/**
 * Local mic for lesson recording, tapped from WebRTC's own capture (a second
 * AudioRecord on the mic would be silenced while the call holds it).
 */
object LessonAudioTap {
  const val SAMPLE_RATE = 48_000
  data class MicHealth(
    val callbacks: Long,
    val worstGapMs: Long,
  )

  private val lock = Object()
  private val ring = ShortArray(SAMPLE_RATE * 2)
  private var readPos = 0L
  private var writePos = 0L
  private var callbackCount = 0L
  private var firstCallbackMs = 0L
  private var lastCallbackMs = 0L
  private var maxCallbackGapMs = 0L

  @Volatile
  var active = false
    set(value) {
      if (value) {
        synchronized(lock) {
          readPos = 0
          writePos = 0
          callbackCount = 0
          firstCallbackMs = 0
          lastCallbackMs = 0
          maxCallbackGapMs = 0
        }
      }
      field = value
    }

  /**
   * Call audio is tagged USAGE_MEDIA so AudioPlaybackCapture can record the
   * partner's voice — Android never allows capturing USAGE_VOICE_COMMUNICATION.
   * Echo cancellation still runs in WebRTC's software AEC.
   */
  fun createAudioDeviceModule(context: Context): AudioDeviceModule {
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build()
    return JavaAudioDeviceModule.builder(context)
      .setEnableVolumeLogger(false)
      .setAudioAttributes(attrs)
      .setSamplesReadyCallback { samples -> onMicSamples(samples) }
      .createAudioDeviceModule()
  }

  private fun onMicSamples(samples: JavaAudioDeviceModule.AudioSamples) {
    if (!active || samples.audioFormat != AudioFormat.ENCODING_PCM_16BIT) return
    val now = SystemClock.elapsedRealtime()
    synchronized(lock) {
      if (firstCallbackMs == 0L) firstCallbackMs = now
      if (lastCallbackMs > 0L) {
        maxCallbackGapMs = maxOf(maxCallbackGapMs, now - lastCallbackMs)
      }
      lastCallbackMs = now
      callbackCount++
    }
    val ch = samples.channelCount.coerceAtLeast(1)
    val bb = ByteBuffer.wrap(samples.data).order(ByteOrder.LITTLE_ENDIAN)
    val frames = samples.data.size / 2 / ch
    val mono = ShortArray(frames) { i ->
      var sum = 0
      for (c in 0 until ch) sum += bb.getShort((i * ch + c) * 2)
      (sum / ch).toShort()
    }
    val out = if (samples.sampleRate == SAMPLE_RATE) mono else resample(mono, samples.sampleRate)
    synchronized(lock) {
      for (s in out) {
        ring[(writePos % ring.size).toInt()] = s
        writePos++
      }
      if (writePos - readPos > ring.size) readPos = writePos - ring.size
    }
  }

  /** Additively mix up to [count] buffered mic samples into [dst]. */
  fun mixInto(dst: ShortArray, count: Int) {
    synchronized(lock) {
      val avail = (writePos - readPos).toInt().coerceAtMost(count)
      for (i in 0 until avail) {
        val m = ring[((readPos + i) % ring.size).toInt()]
        dst[i] = (dst[i] + m).coerceIn(-32768, 32767).toShort()
      }
      readPos += avail
    }
  }

  /** Callback continuity, independent of speech volume (silence still produces samples). */
  fun micHealth(startedMs: Long, stoppedMs: Long): MicHealth = synchronized(lock) {
    val duration = (stoppedMs - startedMs).coerceAtLeast(0)
    val leading = if (firstCallbackMs > 0L) firstCallbackMs - startedMs else duration
    val trailing = if (lastCallbackMs > 0L) stoppedMs - lastCallbackMs else duration
    MicHealth(callbackCount, maxOf(maxCallbackGapMs, leading, trailing))
  }

  private fun resample(src: ShortArray, fromRate: Int): ShortArray {
    if (fromRate <= 0 || src.isEmpty()) return src
    val outLen = (src.size.toLong() * SAMPLE_RATE / fromRate).toInt()
    return ShortArray(outLen) { i ->
      val pos = i.toDouble() * fromRate / SAMPLE_RATE
      val j = pos.toInt().coerceAtMost(src.size - 1)
      val k = (j + 1).coerceAtMost(src.size - 1)
      val t = pos - j
      (src[j] * (1 - t) + src[k] * t).toInt().toShort()
    }
  }
}
