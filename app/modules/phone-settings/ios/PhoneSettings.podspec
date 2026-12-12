Pod::Spec.new do |s|
  s.name           = 'PhoneSettings'
  s.version        = '0.1.0'
  s.summary        = 'Reads the phone settings the Overcastly app depends on'
  s.description    = 'Bluetooth and location permission status, read without asking, and the one-time precise location request'
  s.author         = 'Overcastly'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.source_files = "**/*.{h,m,swift}"
end
