package expo.modules.netqwixmeeting

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.projection.MediaProjection
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.annotation.RequiresApi
import java.io.File
import java.nio.ByteOrder
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * MediaProjection lesson recording (Android counterpart of iOS ReplayKit):
 * screen → H.264, partner voice (playback capture) + local mic (WebRTC tap) → AAC,
 * muxed into one MP4 with a single mixed audio track.
 */
@RequiresApi(Build.VERSION_CODES.Q)
class NativeLessonScreenRecorder(
  private val context: Context,
  private val projection: MediaProjection,
  requestedWidth: Int,
  requestedHeight: Int,
  private val bitrate: Int,
  private val fps: Int,
  private val onSystemStop: () -> Unit,
) {
  private val tag = "NQLessonRecorder"
  val outputFile: File = File(context.cacheDir, "nq-lesson-${UUID.randomUUID()}.mp4")

  private val width: Int
  private val height: Int

  private val muxer = MediaMuxer(outputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
  private val muxLock = Object()
  private var videoTrack = -1
  private var audioTrack = -1
  private var muxerStarted = false
  private var sawVideoKeyFrame = false
  private var wroteSamples = false
  private var wroteVideoSamples = false

  private lateinit var videoCodec: MediaCodec
  private lateinit var audioCodec: MediaCodec
  private var virtualDisplay: VirtualDisplay? = null
  private var playbackRecord: AudioRecord? = null
  private var videoThread: Thread? = null
  private var audioThread: Thread? = null
  @Volatile private var running = false
  private val startNs = System.nanoTime()
  private var startElapsedMs = 0L

  init {
    // Keep the screen's aspect inside the plan's long edge; H.264 encoders want /16.
    val dm = context.resources.displayMetrics
    val screenW = max(1, dm.widthPixels)
    val screenH = max(1, dm.heightPixels)
    val longEdge = max(2, max(requestedWidth, requestedHeight))
    val scale = longEdge.toDouble() / max(screenW, screenH)
    width = roundTo16((screenW * minOf(1.0, scale)))
    height = roundTo16((screenH * minOf(1.0, scale)))
  }

  private fun roundTo16(v: Double): Int = max(16, (v / 16).roundToInt() * 16)

  fun start() {
    projection.registerCallback(object : MediaProjection.Callback() {
      override fun onStop() {
        if (running) onSystemStop()
      }
    }, Handler(Looper.getMainLooper()))

    val vFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
      setInteger(MediaFormat.KEY_BIT_RATE, max(500_000, bitrate))
      setInteger(MediaFormat.KEY_FRAME_RATE, fps)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
      // Static lesson screens emit no frames; repeat so playback stays smooth.
      setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 1_000_000L / fps)
    }
    videoCodec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    videoCodec.configure(vFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    val inputSurface = videoCodec.createInputSurface()
    videoCodec.start()

    val aFormat = MediaFormat.createAudioFormat(
      MediaFormat.MIMETYPE_AUDIO_AAC, LessonAudioTap.SAMPLE_RATE, 1
    ).apply {
      setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      setInteger(MediaFormat.KEY_BIT_RATE, 128_000)
      setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16_384)
    }
    audioCodec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
    audioCodec.configure(aFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    audioCodec.start()

    virtualDisplay = projection.createVirtualDisplay(
      "nq-lesson-record",
      width,
      height,
      context.resources.displayMetrics.densityDpi,
      DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
      inputSurface,
      null,
      null
    )
    playbackRecord = createPlaybackCapture()
    playbackRecord?.startRecording()
    startElapsedMs = SystemClock.elapsedRealtime()
    LessonAudioTap.active = true

    running = true
    videoThread = Thread({ drainVideo() }, "nq-rec-video").apply { start() }
    audioThread = Thread({ pumpAudio() }, "nq-rec-audio").apply { start() }
  }

  @SuppressLint("MissingPermission")
  private fun createPlaybackCapture(): AudioRecord? = try {
    val config = AudioPlaybackCaptureConfiguration.Builder(projection)
      .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
      .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
      .addMatchingUsage(AudioAttributes.USAGE_GAME)
      .build()
    val fmt = AudioFormat.Builder()
      .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
      .setSampleRate(LessonAudioTap.SAMPLE_RATE)
      .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
      .build()
    val minBuf = AudioRecord.getMinBufferSize(
      LessonAudioTap.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
    )
    AudioRecord.Builder()
      .setAudioFormat(fmt)
      .setBufferSizeInBytes(max(minBuf * 2, 8_192))
      .setAudioPlaybackCaptureConfig(config)
      .build()
      .takeIf { it.state == AudioRecord.STATE_INITIALIZED }
  } catch (t: Throwable) {
    Log.w(tag, "Playback capture unavailable — mic only", t)
    null
  }

  /** Playback capture is the audio clock; mic samples are mixed on top. */
  private fun pumpAudio() {
    val chunk = LessonAudioTap.SAMPLE_RATE / 50 // 20 ms
    val pcm = ShortArray(chunk)
    var totalSamples = 0L
    val info = MediaCodec.BufferInfo()
    val audioStartUs = (System.nanoTime() - startNs) / 1000
    while (running) {
      pcm.fill(0)
      val rec = playbackRecord
      val n = if (rec != null) {
        rec.read(pcm, 0, chunk).takeIf { it > 0 } ?: chunk
      } else {
        Thread.sleep(20)
        chunk
      }
      LessonAudioTap.mixInto(pcm, n)
      queueAudio(pcm, n, audioStartUs + totalSamples * 1_000_000L / LessonAudioTap.SAMPLE_RATE, false)
      totalSamples += n
      drainEncoder(audioCodec, info, isVideo = false)
    }
    queueAudio(pcm, 0, audioStartUs + totalSamples * 1_000_000L / LessonAudioTap.SAMPLE_RATE, true)
    drainUntilEos(audioCodec, info, isVideo = false)
  }

  private fun queueAudio(pcm: ShortArray, count: Int, ptsUs: Long, eos: Boolean) {
    val idx = audioCodec.dequeueInputBuffer(10_000)
    if (idx < 0) return
    val buf = audioCodec.getInputBuffer(idx) ?: return
    buf.clear()
    buf.order(ByteOrder.nativeOrder())
    val n = minOf(count, buf.capacity() / 2)
    for (i in 0 until n) buf.putShort(pcm[i])
    audioCodec.queueInputBuffer(
      idx, 0, n * 2, ptsUs,
      if (eos) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0
    )
  }

  private fun drainVideo() {
    val info = MediaCodec.BufferInfo()
    while (running) drainEncoder(videoCodec, info, isVideo = true)
    try {
      videoCodec.signalEndOfInputStream()
    } catch (_: Throwable) {
    }
    drainUntilEos(videoCodec, info, isVideo = true)
  }

  private fun drainUntilEos(codec: MediaCodec, info: MediaCodec.BufferInfo, isVideo: Boolean) {
    val deadline = System.currentTimeMillis() + 3_000
    while (System.currentTimeMillis() < deadline) {
      if (drainEncoder(codec, info, isVideo)) return
    }
  }

  /** Returns true once end-of-stream is seen. */
  private fun drainEncoder(codec: MediaCodec, info: MediaCodec.BufferInfo, isVideo: Boolean): Boolean {
    while (true) {
      val idx = codec.dequeueOutputBuffer(info, 10_000)
      when {
        idx == MediaCodec.INFO_TRY_AGAIN_LATER -> return false
        idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> addTrack(codec.outputFormat, isVideo)
        idx >= 0 -> {
          val eos = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
          val buf = codec.getOutputBuffer(idx)
          if (buf != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
            writeSample(isVideo, buf, info)
          }
          codec.releaseOutputBuffer(idx, false)
          if (eos) return true
        }
      }
    }
  }

  private fun addTrack(format: MediaFormat, isVideo: Boolean) {
    synchronized(muxLock) {
      if (isVideo && videoTrack < 0) videoTrack = muxer.addTrack(format)
      if (!isVideo && audioTrack < 0 && !muxerStarted) {
        audioTrack = muxer.addTrack(format)
      }
      maybeStartMuxer()
    }
  }

  /** Start as soon as both tracks exist, or video-only after 2s if AAC never arrives. */
  private fun maybeStartMuxer() {
    if (muxerStarted || videoTrack < 0) return
    val waited =
      startElapsedMs > 0L &&
        SystemClock.elapsedRealtime() - startElapsedMs >= 2_000L
    if (audioTrack < 0 && !waited) return
    muxer.start()
    muxerStarted = true
    // Samples before start are dropped — ask for a fresh keyframe.
    videoCodec.setParameters(Bundle().apply {
      putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0)
    })
  }

  private fun writeSample(isVideo: Boolean, buf: java.nio.ByteBuffer, info: MediaCodec.BufferInfo) {
    synchronized(muxLock) {
      maybeStartMuxer()
      if (!muxerStarted) return
      if (!isVideo && audioTrack < 0) return
      if (isVideo) {
        if (!sawVideoKeyFrame) {
          if (info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME == 0) return
          sawVideoKeyFrame = true
        }
        // Surface frames carry System.nanoTime() timestamps.
        info.presentationTimeUs -= startNs / 1000
      }
      if (info.presentationTimeUs < 0) return
      buf.position(info.offset)
      buf.limit(info.offset + info.size)
      muxer.writeSampleData(if (isVideo) videoTrack else audioTrack, buf, info)
      wroteSamples = true
      if (isVideo) wroteVideoSamples = true
    }
  }

  /** Blocks until the MP4 is finalized. Returns the file, or throws if nothing was captured. */
  fun stop(): File {
    running = false
    videoThread?.join(5_000)
    audioThread?.join(5_000)
    val stoppedMs = SystemClock.elapsedRealtime()
    val micHealth = LessonAudioTap.micHealth(startElapsedMs, stoppedMs)
    LessonAudioTap.active = false
    try { playbackRecord?.stop() } catch (_: Throwable) {}
    playbackRecord?.release()
    virtualDisplay?.release()
    try { projection.stop() } catch (_: Throwable) {}
    try { videoCodec.stop() } catch (_: Throwable) {}
    try { audioCodec.stop() } catch (_: Throwable) {}
    videoCodec.release()
    audioCodec.release()
    val ok = synchronized(muxLock) {
      try {
        if (muxerStarted) muxer.stop()
        muxerStarted && wroteSamples && wroteVideoSamples
      } catch (t: Throwable) {
        Log.w(tag, "muxer stop failed", t)
        false
      } finally {
        muxer.release()
      }
    }
    if (!ok || !outputFile.exists() || outputFile.length() < 64) {
      outputFile.delete()
      throw IllegalStateException("No recording captured")
    }
    // Keep video-only files: muxer started without AAC still has playable H.264.
    if (audioTrack < 0) {
      Log.w(tag, "Keep video-only files (${outputFile.length()} bytes)")
    }
    val durationMs = (stoppedMs - startElapsedMs).coerceAtLeast(0)
    if (
      durationMs >= 15_000L &&
      (micHealth.callbacks == 0L || micHealth.worstGapMs >= 8_000L)
    ) {
      Log.w(
        tag,
        "mic gap on take, keeping file (callbacks=${micHealth.callbacks}, gapMs=${micHealth.worstGapMs})"
      )
    }
    return outputFile
  }
}
