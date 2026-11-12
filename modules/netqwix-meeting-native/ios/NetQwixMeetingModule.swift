import AVKit
import ExpoModulesCore
import os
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

    /// Whole-process memory: phys_footprint is what iOS weighs against the jetsam limit,
    /// and os_proc_available_memory is the headroom left. The Hermes heap alone says
    /// nothing about video/IOSurface/ReplayKit memory, which is what crashed lessons.
    Function("getMemoryStats") { () -> [String: Double] in
      var info = task_vm_info_data_t()
      var count = mach_msg_type_number_t(
        MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size
      )
      let kr = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
          task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
        }
      }
      let footprintMb = kr == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : -1
      var availableMb: Double = -1
      if #available(iOS 13.0, *) {
        availableMb = Double(os_proc_available_memory()) / 1_048_576
      }
      return ["footprintMb": footprintMb.rounded(), "availableMb": availableMb.rounded()]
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

    AsyncFunction("lessonRecordingFileHasAudio") { (uri: String) -> Bool in
      let path = uri.hasPrefix("file://")
        ? String(uri.dropFirst("file://".count))
        : uri
      let url = URL(fileURLWithPath: path)
      guard FileManager.default.fileExists(atPath: url.path) else { return false }
      let asset = AVURLAsset(url: url)
      return !asset.tracks(withMediaType: .audio).isEmpty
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
