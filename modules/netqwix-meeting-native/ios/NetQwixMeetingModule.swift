import AVKit
import ExpoModulesCore
import UIKit

public class NetQwixMeetingModule: Module {
  private var captureObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("NetQwixMeeting")

    Events("onScreenCaptureChanged")

    Function("isScreenCaptured") { () -> Bool in
      UIScreen.main.isCaptured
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
        "captured": UIScreen.main.isCaptured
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

    AsyncFunction("composeLessonRecording") { (
      framePaths: [String],
      audioPath: String?,
      frameDurationMs: Double,
      bitrate: Double?
    ) -> String in
      let bitrateInt: Int? = {
        guard let bitrate, bitrate > 0 else { return nil }
        return Int(bitrate)
      }()
      let url = try LessonRecordingComposer.compose(
        framePaths: framePaths,
        audioPath: audioPath,
        frameDurationMs: Int(frameDurationMs),
        bitrate: bitrateInt
      )
      return url.absoluteString
    }
  }
}
