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
  /// Why no video frame was written, surfaced in the stop() error so it reaches Sentry.
  private static var videoSamplesSeen = 0
  private static var videoSamplesDropped = 0
  private static var lastWriterIssue: String?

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
    stopQuietly()
    let recorder = RPScreenRecorder.shared()
    guard recorder.isAvailable else {
      throw NSError(
        domain: "NetQwixMeeting",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "ReplayKit unavailable"]
      )
    }

    let w = max(2, width - (width % 2))
    let h = max(2, height - (height % 2))
    let bps = max(500_000, bitrate)
    let frameRate = max(10, min(30, fps))

    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("nq-lesson-\(UUID().uuidString).mp4")
    try? FileManager.default.removeItem(at: url)

    let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    let videoSettings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: w,
      AVVideoHeightKey: h,
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: bps,
        AVVideoExpectedSourceFrameRateKey: frameRate,
      ],
    ]
    let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
    vIn.expectsMediaDataInRealTime = true
    guard writer.canAdd(vIn) else {
      throw NSError(
        domain: "NetQwixMeeting",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Cannot add video input"]
      )
    }
    writer.add(vIn)

    // App audio (peer voice) and mic (local voice) run on separate clocks — one
    // shared input receives out-of-order timestamps and fails the whole writer.
    let appIn = makeAudioInput()
    let micIn = makeAudioInput()
    let appAdded = writer.canAdd(appIn)
    if appAdded { writer.add(appIn) }
    let micAdded = writer.canAdd(micIn)
    if micAdded { writer.add(micIn) }

    writerQueue.sync {
      assetWriter = writer
      videoInput = vIn
      appAudioInput = appAdded ? appIn : nil
      micAudioInput = micAdded ? micIn : nil
      outputURL = url
      sessionStarted = false
      accepting = true
      ownedCapture = true
    }

    let semaphore = DispatchSemaphore(value: 0)
    var startError: Error?
    recorder.isMicrophoneEnabled = true
    recorder.startCapture(handler: { sample, bufferType, error in
      if error != nil { return }
      writerQueue.sync { append(sample, type: bufferType) }
    }, completionHandler: { error in
      startError = error
      semaphore.signal()
    })
    // First use shows the ReplayKit consent alert — give the user time to answer,
    // and never report success while the prompt is still up.
    if semaphore.wait(timeout: .now() + 30) == .timedOut {
      stopQuietly()
      throw NSError(
        domain: "NetQwixMeeting",
        code: 4,
        userInfo: [NSLocalizedDescriptionKey: "Screen recording did not start"]
      )
    }
    if let startError {
      stopQuietly()
      let ns = startError as NSError
      if ns.domain == RPRecordingErrorDomain,
         ns.code == RPRecordingErrorCode.userDeclined.rawValue {
        // JS maps "E_CONSENT" to "declined" and skips the view-shot fallback.
        throw NSError(
          domain: "NetQwixMeeting",
          code: 5,
          userInfo: [NSLocalizedDescriptionKey: "E_CONSENT: screen recording declined"]
        )
      }
      throw startError
    }
  }

  static func stop() throws -> String {
    defer {
      writerQueue.sync {
        ownedCapture = false
      }
    }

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
    var diagnostics = ""
    writerQueue.sync {
      accepting = false
      hadVideoSample = wroteVideoSample
      diagnostics = "video_seen=\(videoSamplesSeen) dropped=\(videoSamplesDropped) "
        + "session_started=\(sessionStarted) writer_status=\(assetWriter?.status.rawValue ?? -1) "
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
        userInfo: [NSLocalizedDescriptionKey: "No recording file"]
      )
    }
    return mixAudioTracks(url).absoluteString
  }

  static func stopQuietly() {
    if RPScreenRecorder.shared().isRecording {
      RPScreenRecorder.shared().stopCapture { _ in }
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
    guard accepting, let writer = assetWriter else { return }
    if type == .video { videoSamplesSeen += 1 }
    if writer.status == .failed {
      lastWriterIssue = "writer failed: \(writer.error?.localizedDescription ?? "unknown")"
      return
    }
    guard CMSampleBufferDataIsReady(sample) else { return }
    if !sessionStarted {
      // Open the take on the first video frame, not a stray audio buffer.
      guard type == .video else { return }
      guard writer.startWriting() else {
        lastWriterIssue = "startWriting failed: \(writer.error?.localizedDescription ?? "unknown")"
        return
      }
      writer.startSession(atSourceTime: CMSampleBufferGetPresentationTimeStamp(sample))
      sessionStarted = true
    }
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
      lastWriterIssue = "append failed: \(writer.error?.localizedDescription ?? "unknown") status=\(writer.status.rawValue)"
    }
  }

  private static func makeAudioInput() -> AVAssetWriterInput {
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatMPEG4AAC,
      AVNumberOfChannelsKey: 1,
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
  }
}
