package com.overcastly.huntclub.phonesettings

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.location.LocationManager
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import androidx.core.location.LocationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Phone settings the radio link and the radio search depend on, read without asking. The only
 * call that shows anything is requestIgnoreBatteryOptimizations (the system's own dialog).
 */
class PhoneSettingsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PhoneSettings")

    /** True when Android leaves the app out of battery optimisation (Doze, app standby). */
    Function("isIgnoringBatteryOptimizations") {
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      power.isIgnoringBatteryOptimizations(context.packageName)
    }

    /**
     * Android's standard dialog asking to leave the app out of battery optimisation, or, on a
     * phone without it, the battery optimisation list in Settings.
     */
    Function("requestIgnoreBatteryOptimizations") {
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val ask = Intent(
        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
        Uri.parse("package:${context.packageName}")
      )
      try {
        activity.startActivity(ask)
      } catch (e: ActivityNotFoundException) {
        activity.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
      }
    }

    /** The phone's Location switch (Android 11 and older only find Bluetooth radios with it on). */
    Function("isLocationEnabled") {
      val location = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
      LocationManagerCompat.isLocationEnabled(location)
    }
  }
}
