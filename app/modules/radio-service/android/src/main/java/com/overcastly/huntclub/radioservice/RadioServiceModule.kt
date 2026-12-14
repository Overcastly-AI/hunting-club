package com.overcastly.huntclub.radioservice

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RadioServiceModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RadioService")

    /**
     * Starts (or updates) the foreground service and its persistent notification; the service
     * keeps the HeadlessJS task `taskKey` open while it runs.
     */
    Function("start") { title: String, body: String, channelName: String, taskKey: String ->
      val intent = Intent(context, RadioLinkService::class.java)
        .putExtra(RadioLinkService.EXTRA_TITLE, title)
        .putExtra(RadioLinkService.EXTRA_BODY, body)
        .putExtra(RadioLinkService.EXTRA_CHANNEL_NAME, channelName)
        .putExtra(RadioLinkService.EXTRA_TASK_KEY, taskKey)
      ContextCompat.startForegroundService(context, intent)
    }

    /** False once Android refused the service after `start` returned (see RadioLinkService.refuse). */
    Function("isRunning") {
      RadioLinkService.running
    }

    Function("stop") {
      context.stopService(Intent(context, RadioLinkService::class.java))
    }
  }
}
