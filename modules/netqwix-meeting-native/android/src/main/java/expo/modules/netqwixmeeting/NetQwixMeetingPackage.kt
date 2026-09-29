package expo.modules.netqwixmeeting

import android.app.Application
import android.content.Context
import android.util.Log
import com.oney.WebRTCModule.WebRTCModuleOptions
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

class NetQwixMeetingPackage : Package {
  override fun createApplicationLifecycleListeners(
    context: Context
  ): List<ApplicationLifecycleListener> = listOf(
    object : ApplicationLifecycleListener {
      // Must run before react-native-webrtc builds its PeerConnectionFactory.
      override fun onCreate(application: Application) {
        try {
          val options = WebRTCModuleOptions.getInstance()
          if (options.audioDeviceModule == null) {
            options.audioDeviceModule = LessonAudioTap.createAudioDeviceModule(application)
          }
        } catch (t: Throwable) {
          Log.w("NetQwixMeeting", "Lesson audio tap unavailable", t)
        }
      }
    }
  )
}
