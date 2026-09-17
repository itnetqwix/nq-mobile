import ReplayKit
import AVFoundation
import Foundation

/// In-app ReplayKit capture for Plus+ lesson recording (all paid plans).
@available(iOS 11.0, *)
enum NativeLessonScreenRecorder {
  private static var assetWriter: AVAssetWriter?
  private static var videoInput: AVAssetWriterInput?
  private static var audioInput: AVAssetWriterInput?
  private static var outputURL: URL?
  private static var sessionStarted = false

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

    let audioSettings: [String: Any] = [
      AVFormatIDKey: kAudioFormatMPEG4AAC,
      AVNumberOfChannelsKey: 1,
      AVSampleRateKey: 44_100,
      AVEncoderBitRateKey: 128_000,
    ]
    let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
    aIn.expectsMediaDataInRealTime = true
    if writer.canAdd(aIn) {
      writer.add(aIn)
      audioInput = aIn
    } else {
      audioInput = nil
    }

    assetWriter = writer
    videoInput = vIn
    outputURL = url
    sessionStarted = false

    let semaphore = DispatchSemaphore(value: 0)
    var startError: Error?
    recorder.isMicrophoneEnabled = true
    recorder.startCapture(handler: { sample, bufferType, error in
      if let error {
        startError = error
        return
      }
      guard let writer = assetWriter else { return }
      if writer.status == .failed { return }
      if !sessionStarted {
        sessionStarted = true
        writer.startWriting()
        writer.startSession(atSourceTime: CMSampleBufferGetPresentationTimeStamp(sample))
      }
      switch bufferType {
      case .video:
        if let vIn = videoInput, vIn.isReadyForMoreMediaData {
          vIn.append(sample)
        }
      case .audioApp, .audioMic:
        if let aIn = audioInput, aIn.isReadyForMoreMediaData {
          aIn.append(sample)
        }
      @unknown default:
        break
      }
    }, completionHandler: { error in
      startError = error
      semaphore.signal()
    })
    _ = semaphore.wait(timeout: .now() + 8)
    if let startError { throw startError }
  }

  static func stop() throws -> String {
    let semaphore = DispatchSemaphore(value: 0)
    var stopError: Error?
    RPScreenRecorder.shared().stopCapture { error in
      stopError = error
      semaphore.signal()
    }
    _ = semaphore.wait(timeout: .now() + 8)
    if let stopError { throw stopError }

    videoInput?.markAsFinished()
    audioInput?.markAsFinished()
    let writer = assetWriter
    let url = outputURL
    let finishSem = DispatchSemaphore(value: 0)
    writer?.finishWriting {
      finishSem.signal()
    }
    _ = finishSem.wait(timeout: .now() + 15)

    defer { clearState() }
    guard let url, FileManager.default.fileExists(atPath: url.path) else {
      throw NSError(
        domain: "NetQwixMeeting",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "No recording file"]
      )
    }
    return url.absoluteString
  }

  static func stopQuietly() {
    if RPScreenRecorder.shared().isRecording {
      RPScreenRecorder.shared().stopCapture { _ in }
    }
    clearState()
  }

  private static func clearState() {
    assetWriter = nil
    videoInput = nil
    audioInput = nil
    outputURL = nil
    sessionStarted = false
  }
}
