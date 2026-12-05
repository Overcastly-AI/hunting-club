const path = require('path');
// Expo's default config plus Sentry's debug ids, which tie crash reports to their source maps.
// It changes nothing at runtime; crash reporting itself is off without a DSN (src/crash/sentry.ts).
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

/** zod's every-locale index (ESM or CommonJS build), and its English-only stand-in. */
const ZOD_LOCALES_INDEX = /[\\/]zod[\\/]v4[\\/]locales[\\/]index\.c?js$/;
const ZOD_LOCALES_ENGLISH = path.join(__dirname, 'metro', 'zodLocalesEnglish.js');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolved = context.resolveRequest(context, moduleName, platform);
  return resolved.type === 'sourceFile' && ZOD_LOCALES_INDEX.test(resolved.filePath)
    ? { type: 'sourceFile', filePath: ZOD_LOCALES_ENGLISH }
    : resolved;
};

module.exports = config;
