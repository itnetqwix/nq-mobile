import ReplayKit
import AVFoundation
import Foundation

/// In-app ReplayKit capture for Plus+ lesson recording (all paid plans).
@available(iOS 11.0, *)
enum NativeLessonScreenRecorder {
  /// ReplayKit calls back on its own queue; all writer state is touched only here
  /// so stop() never races an in-flight append (append after markAsFinished throws).
  private static let writerQueue = DispatchQueue(label: "nq.lesson.record.writer")
  private static var assetWriter: AVAssetWriter?
  private static var videoInput: AVAssetWriterInput?
  private static var appAudioInput: AVAssetWriterInput?
  private static var micAudioInput: AVAssetWriterInput?
  private static var outputURL: URL?
  private static var sessionStarted = false
  private static var wroteVideoSample = false
  private static var accepting = false
  private static var ownedCapture = false

  /// Requested capture (from the plan); the writer is built from the first real frame.
  private static var plannedWidth = 0
  private static var plannedHeight = 0
  private static var plannedBitrate = 0
  private static var plannedFps = 24

  /// A failed AVAssetWriter cannot recover, so each failure moves to a simpler
  /// writer instead of ending the take: 0 = video + both audio tracks,
  /// 1 = video only, 2 = video only with baseline H.264 and no tuning keys.
  private static let maxWriterAttempts = 3
  private static var writerAttempt = 0
  private static var writerGaveUp = false

  /// Why no video frame was written, surfaced in the stop() error so it reaches Sentry.
  private static var videoSamplesSeen = 0
  private static var videoSamplesDropped = 0
  private static var lastWriterIssue: String?
  private static var captureStartedAt: TimeInterval = 0
  private static var firstMicSampleAt: TimeInterval = 0
  private static var lastMicSampleAt: TimeInterval = 0
  private static var maxMicGapSeconds: TimeInterval = 0
  private static var micSamplesSeen = 0
  private static let unhealthyMicGapSeconds: TimeInterval = 8
  private static let micHealthMinimumTakeSeconds: TimeInterval = 15

  static var isOwnedCapture: Bool {
    writerQueue.sync { ownedCapture }
  }

  static var isAvailable: Bool {
    RPScreenRecorder.shared().isAvailable
  }

  static func start(
    width: Int,
    height: Int,
    bitrate: Int,
    fps: Int
  ) throws {
    // Must wait — fire-and-forget stopCapture left ReplayKit in `isRecording`
    // and the next startCapture failed with #-5830 (already recording).
    stopQuietly()
    let recorder = RPScreenRecorder.shared()
    guard recorder.isAvailable else {
      throw NSError(
        domain: "NetQwixMeeting",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "ReplayKit unavailable"]
      )
    }

    writerQueue.sync {
      plannedWidth = max(2, width)
      plannedHeight = max(2, height)
      plannedBitrate = max(500_000, bitrate)
      plannedFps = max(10, min(30, fps))
      writerAttempt = 0
      writerGaveUp = false
      clearState()
      accepting = true
      ownedCapture = true
    }

    recorder.isMicrophoneEnabled = true
    var startError = beginCapture(recorder)
    // "Recording failed to start" is often transient (a previous capture still
    // tearing down). The consent prompt was already answered, so one quiet retry
    // does not show it again.
    if let err = startError as NSError?, isTransientStartFailure(err) {
      if recorder.isRecording {
        let done = DispatchSemaphore(value: 0)
        recorder.stopCapture { _ in done.signal() }
        _ = done.wait(timeout: .now() + 3)
      }
      Thread.sleep(forTimeInterval: 0.6)
      startError = beginCapture(recorder)
    }

    if let startError {
      let ns = startError as NSError
      // Already capturing: keep that session instead of failing the take.
      if recorder.isRecording, isAlreadyRecordingError(ns) {
        writerQueue.sync {
          accepting = true
          ownedCapture = true
        }
        return
      }
      stopQuietly()
      if ns.domain == "NetQwixMeeting", ns.code == 4 { throw startError }
      if ns.domain == RPRecordingErrorDomain,
         ns.code == RPRecordingErrorCode.userDeclined.rawValue {
        // JS maps "E_CONSENT" to "declined" and skips the view-shot fallback.
        throw NSError(
          domain: "NetQwixMeeting",
          code: 5,
          userInfo: [NSLocalizedDescriptionKey: "E_CONSENT: screen recording declined"]
        )
      }
      throw NSError(
        domain: "NetQwixMeeting",
        code: 6,
        userInfo: [NSLocalizedDescriptionKey: "Recording failed to start (\(describe(startError)))"]
      )
    }
  }

  /// ReplayKit #-5804 failedToStart and #-5830 already-recording.
  private static func isTransientStartFailure(_ err: NSError) -> Bool {
    err.domain == RPRecordingErrorDomain && (
      err.code == RPRecordingErrorCode.failedToStart.rawValue ||
      isAlreadyRecordingError(err)
    )
  }

  private static func isAlreadyRecordingError(_ err: NSError) -> Bool {
    if err.domain == RPRecordingErrorDomain, err.code == -5830 { return true }
    return err.localizedDescription.localizedCaseInsensitiveContains("already in recording")
  }

  /// Starts ReplayKit and waits for its completion. First use shows the consent
  /// alert — give the user time to answer, and never report success while it is up.
  private static func beginCapture(_ recorder: RPScreenRecorder) -> Error? {
    let semaphore = DispatchSemaphore(value: 0)
    var startError: Error?
    recorder.startCapture(handler: { sample, bufferType, error in
      if error != nil { return }
      writerQueue.sync { append(sample, type: bufferType) }
    }, completionHandler: { error in
      startError = error
      semaphore.signal()
    })
    if semaphore.wait(timeout: .now() + 30) == .timedOut {
      return NSError(
        domain: "NetQwixMeeting",
        code: 4,
        userInfo: [NSLocalizedDescriptionKey: "Screen recording did not start"]
      )
    }
    return startError
  }

  static func stop() throws -> String {
    defer {
      writerQueue.sync {
        ownedCapture = false
      }
    }

    let captureEndedAt = Date().timeIntervalSince1970
    let semaphore = DispatchSemaphore(value: 0)
    var stopError: Error?
    RPScreenRecorder.shared().stopCapture { error in
      stopError = error
      semaphore.signal()
    }
    _ = semaphore.wait(timeout: .now() + 8)

    var writer: AVAssetWriter?
    var url: URL?
    var hadVideoSample = false
    var micHealthy = true
    var diagnostics = ""
    writerQueue.sync {
      accepting = false
      let stoppedAt = captureEndedAt
      let takeSeconds = max(0, stoppedAt - captureStartedAt)
      let leadingGap = firstMicSampleAt > 0 ? firstMicSampleAt - captureStartedAt : takeSeconds
      let trailingGap = lastMicSampleAt > 0 ? stoppedAt - lastMicSampleAt : takeSeconds
      let worstMicGap = max(maxMicGapSeconds, leadingGap, trailingGap)
      micHealthy = takeSeconds < micHealthMinimumTakeSeconds
        || (micSamplesSeen > 0 && worstMicGap < unhealthyMicGapSeconds)
      hadVideoSample = wroteVideoSample
      diagnostics = "video_seen=\(videoSamplesSeen) dropped=\(videoSamplesDropped) "
        + "session_started=\(sessionStarted) writer_status=\(assetWriter?.status.rawValue ?? -1) "
        + "attempt=\(writerAttempt) gave_up=\(writerGaveUp) "
        + "mic_seen=\(micSamplesSeen) mic_gap=\(String(format: "%.1f", worstMicGap))s "
        + "issue=\(lastWriterIssue ?? "none")"
      if sessionStarted, let w = assetWriter, w.status == .writing {
        videoInput?.markAsFinished()
        appAudioInput?.markAsFinished()
        micAudioInput?.markAsFinished()
        writer = w
        url = outputURL
      } else {
        assetWriter?.cancelWriting()
      }
      clearState()
    }

    if !hadVideoSample {
      writer?.cancelWriting()
    }
    guard let writer, let url, hadVideoSample else {
      throw stopError ?? NSError(
        domain: "NetQwixMeeting",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "No recording captured (\(diagnostics))"]
      )
    }

    let finishSem = DispatchSemaphore(value: 0)
    writer.finishWriting {
      finishSem.signal()
    }
    _ = finishSem.wait(timeout: .now() + 15)

    guard writer.status == .completed,
          FileManager.default.fileExists(atPath: url.path) else {
      throw writer.error ?? NSError(
        domain: "NetQwixMeeting",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "No recording file (\(diagnostics))"]
      )
    }
    // Keep the file even if mic callbacks gapped — silent video beats an empty locker.
    if !micHealthy {
      NSLog("NQLessonRecorder: mic gap on take, keeping file (%@)", diagnostics)
    }
    // Keep video-only files. Deleting them here left the locker empty
    // (MOBILE-APPLICATION-16) even when ReplayKit had thousands of frames.
    return mixAudioTracks(url).absoluteString
  }

  static func stopQuietly() {
    let recorder = RPScreenRecorder.shared()
    if recorder.isRecording {
      let done = DispatchSemaphore(value: 0)
      recorder.stopCapture { _ in done.signal() }
      _ = done.wait(timeout: .now() + 3)
    }
    writerQueue.sync {
      accepting = false
      ownedCapture = false
      if assetWriter?.status == .writing {
        assetWriter?.cancelWriting()
      }
      clearState()
    }
  }

  /// Runs on writerQueue.
  private static func append(_ sample: CMSampleBuffer, type: RPSampleBufferType) {
    guard accepting, !writerGaveUp else { return }
    if captureStartedAt == 0 { captureStartedAt = Date().timeIntervalSince1970 }
    if type == .video { videoSamplesSeen += 1 }
    if type == .audioMic {
      let now = Date().timeIntervalSince1970
      if firstMicSampleAt == 0 { firstMicSampleAt = now }
      if lastMicSampleAt > 0 {
        maxMicGapSeconds = max(maxMicGapSeconds, now - lastMicSampleAt)
      }
      lastMicSampleAt = now
      micSamplesSeen += 1
    }

    if let failed = assetWriter, failed.status == .failed {
      failAttempt("writer failed: \(describe(failed.error))")
    }
    guard !writerGaveUp, CMSampleBufferDataIsReady(sample) else { return }

    if assetWriter == nil {
      // Open the take on the first video frame, not a stray audio buffer — the
      // frame also gives the real capture size the writer must be built for.
      guard type == .video, makeWriter(from: sample) else { return }
    }
    guard let writer = assetWriter else { return }

    let input: AVAssetWriterInput?
    switch type {
    case .video: input = videoInput
    case .audioApp: input = appAudioInput
    case .audioMic: input = micAudioInput
    @unknown default: input = nil
    }
    guard let input else { return }
    guard input.isReadyForMoreMediaData else {
      if type == .video { videoSamplesDropped += 1 }
      return
    }
    if input.append(sample) {
      if type == .video {
        wroteVideoSample = true
      }
    } else if type == .video {
      videoSamplesDropped += 1
      lastWriterIssue = "append failed: \(describe(writer.error)) status=\(writer.status.rawValue)"
    }
  }

  /// Runs on writerQueue. Records why this writer died and arms the next, simpler one.
  private static func failAttempt(_ reason: String) {
    lastWriterIssue = "attempt\(writerAttempt) \(reason)"
    let dead = assetWriter
    let deadURL = outputURL
    dead?.cancelWriting()
    if let deadURL { try? FileManager.default.removeItem(at: deadURL) }
    assetWriter = nil
    videoInput = nil
    appAudioInput = nil
    micAudioInput = nil
    outputURL = nil
    sessionStarted = false
    wroteVideoSample = false
    writerAttempt += 1
    if writerAttempt >= maxWriterAttempts { writerGaveUp = true }
  }

  /// Runs on writerQueue. Builds the writer from the first frame's real size.
  private static func makeWriter(from sample: CMSampleBuffer) -> Bool {
    guard let pixels = CMSampleBufferGetImageBuffer(sample) else { return false }
    let srcW = CVPixelBufferGetWidth(pixels)
    let srcH = CVPixelBufferGetHeight(pixels)
    guard srcW >= 2, srcH >= 2 else { return false }

    // Keep the screen's aspect ratio; never encode larger than the plan allows.
    let plannedLong = max(plannedWidth, plannedHeight)
    let srcLong = max(srcW, srcH)
    let scale = srcLong > plannedLong ? Double(plannedLong) / Double(srcLong) : 1.0
    let w = max(2, Int(Double(srcW) * scale) & ~1)
    let h = max(2, Int(Double(srcH) * scale) & ~1)

    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("nq-lesson-\(UUID().uuidString).mp4")
    try? FileManager.default.removeItem(at: url)

    let writer: AVAssetWriter
    do {
      writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    } catch {
      failAttempt("create failed: \(describe(error))")
      return false
    }

    var compression: [String: Any] = [:]
    if writerAttempt < 2 {
      compression[AVVideoAverageBitRateKey] = plannedBitrate
      compression[AVVideoExpectedSourceFrameRateKey] = plannedFps
      compression[AVVideoProfileLevelKey] = AVVideoProfileLevelH264HighAutoLevel
    } else {
      compression[AVVideoProfileLevelKey] = AVVideoProfileLevelH264BaselineAutoLevel
    }
    let videoSettings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: w,
      AVVideoHeightKey: h,
      AVVideoCompressionPropertiesKey: compression,
    ]
    let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
    vIn.expectsMediaDataInRealTime = true
    guard writer.canAdd(vIn) else {
      failAttempt("cannot add video input (\(w)x\(h))")
      return false
    }
    writer.add(vIn)

    // App audio (peer voice) and mic (local voice) run on separate clocks — one
    // shared input receives out-of-order timestamps and fails the whole writer.
    // Retries drop audio: a failing audio input takes the video down with it.
    var appIn: AVAssetWriterInput?
    var micIn: AVAssetWriterInput?
    if writerAttempt == 0 {
      // ReplayKit app audio is stereo and the mic is mono. The writer does not
      // down-mix, so a channel-count mismatch fails the whole writer.
      let a = makeAudioInput(channels: 2)
      let m = makeAudioInput(channels: 1)
      if writer.canAdd(a) { writer.add(a); appIn = a }
      if writer.canAdd(m) { writer.add(m); micIn = m }
    }

    guard writer.startWriting() else {
      assetWriter = writer
      outputURL = url
      failAttempt("startWriting failed: \(describe(writer.error))")
      return false
    }
    writer.startSession(atSourceTime: CMSampleBufferGetPresentationTimeStamp(sample))

    assetWriter = writer
    videoInput = vIn
    appAudioInput = appIn
    micAudioInput = micIn
    outputURL = url
    sessionStarted = true
    if writerAttempt > 0 {
      lastWriterIssue = "\(lastWriterIssue ?? "") -> recovered with simpler writer \(w)x\(h)"
    }
    return true
  }

  /// Domain, code and the underlying error: "The operation could not be completed"
  /// alone says nothing about which setting AVFoundation rejected.
  private static func describe(_ error: Error?) -> String {
    guard let ns = error as NSError? else { return "unknown" }
    var text = "\(ns.domain)#\(ns.code) \(ns.localizedDescription)"
    if let under = ns.userInfo[NSUnderlyingErrorKey] as? NSError {
      text += " <- \(under.domain)#\(under.code) \(under.localizedDescription)"
    }
    return text
  }

  private static func makeAudioInput(channels: Int) -> AVAssetWriterInput {
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatMPEG4AAC,
      AVNumberOfChannelsKey: channels,
      AVSampleRateKey: 44_100,
      AVEncoderBitRateKey: 128_000,
    ]
    let input = AVAssetWriterInput(mediaType: .audio, outputSettings: settings)
    input.expectsMediaDataInRealTime = true
    return input
  }

  /// Players and the backend transcode (`-map 0:a:0`) keep only the first audio
  /// track — fold app + mic into one so both voices survive. Audio-only encode +
  /// video passthrough, so stop stays fast. Returns the original file on failure.
  private static func mixAudioTracks(_ url: URL) -> URL {
    let asset = AVURLAsset(url: url)
    let audioTracks = asset.tracks(withMediaType: .audio)
    guard audioTracks.count >= 2,
          let video = asset.tracks(withMediaType: .video).first else { return url }

    let dir = FileManager.default.temporaryDirectory
    let base = url.deletingPathExtension().lastPathComponent
    let mixURL = dir.appendingPathComponent("\(base)-mix.m4a")
    let outURL = dir.appendingPathComponent("\(base)-final.mp4")

    let audioComp = AVMutableComposition()
    for track in audioTracks {
      guard let t = audioComp.addMutableTrack(
        withMediaType: .audio,
        preferredTrackID: kCMPersistentTrackID_Invalid
      ) else { continue }
      try? t.insertTimeRange(track.timeRange, of: track, at: track.timeRange.start)
    }
    guard export(audioComp, to: mixURL, preset: AVAssetExportPresetAppleM4A, type: .m4a) else {
      return url
    }
    defer { try? FileManager.default.removeItem(at: mixURL) }

    let mixed = AVURLAsset(url: mixURL)
    let finalComp = AVMutableComposition()
    guard let mixedTrack = mixed.tracks(withMediaType: .audio).first,
          let v = finalComp.addMutableTrack(
            withMediaType: .video,
            preferredTrackID: kCMPersistentTrackID_Invalid
          ),
          let a = finalComp.addMutableTrack(
            withMediaType: .audio,
            preferredTrackID: kCMPersistentTrackID_Invalid
          ),
          (try? v.insertTimeRange(video.timeRange, of: video, at: video.timeRange.start)) != nil,
          (try? a.insertTimeRange(mixedTrack.timeRange, of: mixedTrack, at: .zero)) != nil
    else { return url }
    v.preferredTransform = video.preferredTransform

    guard export(finalComp, to: outURL, preset: AVAssetExportPresetPassthrough, type: .mp4) else {
      return url
    }
    try? FileManager.default.removeItem(at: url)
    return outURL
  }

  private static func export(
    _ asset: AVAsset,
    to url: URL,
    preset: String,
    type: AVFileType
  ) -> Bool {
    try? FileManager.default.removeItem(at: url)
    guard let session = AVAssetExportSession(asset: asset, presetName: preset) else {
      return false
    }
    session.outputURL = url
    session.outputFileType = type
    let done = DispatchSemaphore(value: 0)
    session.exportAsynchronously { done.signal() }
    done.wait()
    return session.status == .completed
  }

  /// Runs on writerQueue.
  private static func clearState() {
    assetWriter = nil
    videoInput = nil
    appAudioInput = nil
    micAudioInput = nil
    outputURL = nil
    sessionStarted = false
    wroteVideoSample = false
    videoSamplesSeen = 0
    videoSamplesDropped = 0
    lastWriterIssue = nil
    captureStartedAt = 0
    firstMicSampleAt = 0
    lastMicSampleAt = 0
    maxMicGapSeconds = 0
    micSamplesSeen = 0
    writerAttempt = 0
    writerGaveUp = false
  }
}
