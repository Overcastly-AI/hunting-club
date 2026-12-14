import CoreBluetooth
import CoreLocation
import ExpoModulesCore

/**
 * Phone settings the radio link and the check-in pin depend on, read without asking: reading
 * them never shows a system prompt. The only call that shows anything is requestFullAccuracy
 * (iOS's one-time precise location prompt, worded by NSLocationTemporaryUsageDescriptionDictionary).
 */
public final class PhoneSettingsModule: Module {
  /** Held while iOS shows the precise location prompt: a released manager never calls back. */
  private var accuracyManager: CLLocationManager?

  public func definition() -> ModuleDefinition {
    Name("PhoneSettings")

    /** CBManager.authorization: readable before Bluetooth starts (starting it is what asks). */
    Function("bluetoothAuthorization") { () -> String in
      switch CBManager.authorization {
      case .allowedAlways: return "granted"
      case .notDetermined: return "notDetermined"
      default: return "denied"
      }
    }

    /** The real location permission now (a lapsed "Allow Once" reads notDetermined). */
    AsyncFunction("locationAuthorization") { () -> String in
      switch CLLocationManager().authorizationStatus {
      case .authorizedWhenInUse, .authorizedAlways: return "granted"
      case .notDetermined: return "notDetermined"
      default: return "denied"
      }
    }.runOnQueue(.main)

    /** "full" or "reduced" (the hunter turned Precise Location off). */
    AsyncFunction("locationAccuracy") { () -> String in
      return accuracyName(CLLocationManager().accuracyAuthorization)
    }.runOnQueue(.main)

    /** Asks for precise location for this session; resolves with the accuracy after the prompt. */
    AsyncFunction("requestFullAccuracy") { (purposeKey: String, promise: Promise) in
      let manager = CLLocationManager()
      if manager.accuracyAuthorization == .fullAccuracy {
        promise.resolve("full")
        return
      }
      self.accuracyManager = manager
      manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: purposeKey) { _ in
        promise.resolve(accuracyName(manager.accuracyAuthorization))
        self.accuracyManager = nil
      }
    }.runOnQueue(.main)

    /**
     * Keeps a file or folder (and, for a folder, all it holds) out of iCloud and computer backups:
     * the app's database lives under Documents, which iOS backs up unless told otherwise.
     */
    Function("excludeFromBackup") { (path: String) -> Bool in
      var url = URL(fileURLWithPath: path)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      do {
        try url.setResourceValues(values)
        return true
      } catch {
        return false
      }
    }
  }
}

private func accuracyName(_ accuracy: CLAccuracyAuthorization) -> String {
  return accuracy == .fullAccuracy ? "full" : "reduced"
}
