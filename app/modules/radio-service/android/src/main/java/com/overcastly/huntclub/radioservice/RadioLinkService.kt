package com.overcastly.huntclub.radioservice

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Foreground service of type connectedDevice. It does no Bluetooth work itself:
 * it only keeps the app process alive (and visible to the user) while the app
 * holds a link to the radio, so the link survives the app going to the
 * background. All text comes from JavaScript.
 */
class RadioLinkService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: ""
    val body = intent?.getStringExtra(EXTRA_BODY) ?: ""
    val channelName = intent?.getStringExtra(EXTRA_CHANNEL_NAME) ?: title

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(NotificationManager::class.java)
      val channel = NotificationChannel(CHANNEL_ID, channelName, NotificationManager.IMPORTANCE_LOW)
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }

    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launch?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(contentIntent)
      .build()

    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
    } else {
      0
    }
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
    } catch (refused: IllegalStateException) {
      // Android 12+: ForegroundServiceStartNotAllowedException (a start from the background).
      // Android 14+: MissingForegroundServiceTypeException and the other
      // ForegroundServiceTypeExceptions. All are IllegalStateExceptions; caught by that type so
      // no class newer than the device is referenced.
      return refuse()
    } catch (refused: SecurityException) {
      // Android 14+: the connectedDevice type without its permission (Nearby devices).
      return refuse()
    }
    running = true
    // Not START_STICKY: the service holds no link itself (the Bluetooth link lives in JavaScript).
    // If the system kills the process, a sticky restart would bring back only this service, with
    // a null intent and no JavaScript, so a notice saying the link is on while nothing listens to
    // the radio. The app starts it again, while on screen, on its next launch.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  /**
   * Android refused the foreground service. Stop instead of crashing; JavaScript sees
   * `isRunning` false and starts it again when the app is back on screen.
   */
  private fun refuse(): Int {
    running = false
    stopSelf()
    return START_NOT_STICKY
  }

  companion object {
    /** True while the service is in the foreground; read by RadioServiceModule.isRunning. */
    @Volatile
    var running = false
      private set


    const val CHANNEL_ID = "radio-link"
    const val NOTIFICATION_ID = 314
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_CHANNEL_NAME = "channelName"
  }
}
