import AVKit
import ExpoModulesCore
import ReplayKit
import UIKit

public class NetQwixMeetingModule: Module {
  private var captureObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("NetQwixMeeting")

    Events("onScreenCaptureChanged")

    Function("isScreenCaptured") { () -> Bool in
      self.isExternallyCaptured()
    }

    Function("isNativeLessonRecordAvailable") { () -> Bool in
      if #available(iOS 11.0, *) {
        return NativeLessonScreenRecorder.isAvailable
      }
      return false
    }

    OnStartObserving {
      if self.captureObserver != nil { return }
      self.captureObserver = NotificationCenter.default.addObserver(
        forName: UIScreen.capturedDidChangeNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onScreenCaptureChanged", [
          "captured": UIScreen.main.isCaptured
        ])
      }
      self.sendEvent("onScreenCaptureChanged", [
        "captured": self.isExternallyCaptured()
      ])
    }

    OnStopObserving {
      if let obs = self.captureObserver {
        NotificationCenter.default.removeObserver(obs)
        self.captureObserver = nil
      }
    }

    Function("isPipSupported") { () -> Bool in
      if #available(iOS 15.0, *) {
        return AVPictureInPictureController.isPictureInPictureSupported()
      }
      return false
    }

    AsyncFunction("enterPipMode") { (_ width: Double, _ height: Double) in
      // iOS lesson PiP is driven by react-native-webrtc `iosPIP` on MeetingIosPipHost.
    }

    AsyncFunction("exitPipMode") {
    }

    AsyncFunction("startNativeLessonRecord") { (
      width: Double,
      height: Double,
      bitrate: Double,
      fps: Double
    ) in
      if #available(iOS 11.0, *) {
        try NativeLessonScreenRecorder.start(
          width: Int(width),
          height: Int(height),
          bitrate: Int(bitrate),
          fps: Int(fps)
        )
      } else {
        throw NSError(
          domain: "NetQwixMeeting",
          code: 10,
          userInfo: [NSLocalizedDescriptionKey: "iOS 11+ required"]
        )
      }
    }

    AsyncFunction("stopNativeLessonRecord") { () -> String in
      if #available(iOS 11.0, *) {
        return try NativeLessonScreenRecorder.stop()
      }
      throw NSError(
        domain: "NetQwixMeeting",
        code: 10,
        userInfo: [NSLocalizedDescriptionKey: "iOS 11+ required"]
      )
    }

    AsyncFunction("composeLessonRecording") { (
      framePaths: [String],
      audioPath: String?,
      frameDurationMs: Double,
      bitrate: Double?,
      frameTimestampsMs: [Double]?
    ) -> String in
      let bitrateInt: Int? = {
        guard let bitrate, bitrate > 0 else { return nil }
        return Int(bitrate)
      }()
      let url = try LessonRecordingComposer.compose(
        framePaths: framePaths,
        audioPath: audioPath,
        frameDurationMs: Int(frameDurationMs),
        bitrate: bitrateInt,
        frameTimestampsMs: frameTimestampsMs
      )
      return url.absoluteString
    }
  }

  private func isExternallyCaptured() -> Bool {
    guard UIScreen.main.isCaptured else { return false }
    if #available(iOS 11.0, *) {
      return !NativeLessonScreenRecorder.isOwnedCapture
    }
    return true
  }
}
