// Android 11+ (package visibility) tells an app whether another app can open a link only for the
// intents its manifest declares under <queries>. Send feedback asks whether the phone has a mail
// app (Linking.canOpenURL) before opening one, so this declares the mail intent (SENDTO with the
// mail scheme, given by app.config.ts from src/about/mailScheme.ts). iOS declares the same scheme
// in its Info.plist (LSApplicationQueriesSchemes).
const { withAndroidManifest } = require('expo/config-plugins');

const SENDTO = 'android.intent.action.SENDTO';

/** Adds the SENDTO `scheme` intent to the manifest's <queries>, once. */
function addMailQuery(manifest, scheme) {
  const queries = (manifest.queries ??= [{}]);
  const intents = (queries[0].intent ??= []);
  const declared = intents.some((intent) =>
    (intent.data ?? []).some((data) => data.$['android:scheme'] === scheme),
  );
  if (!declared)
    intents.push({
      action: [{ $: { 'android:name': SENDTO } }],
      data: [{ $: { 'android:scheme': scheme } }],
    });
  return manifest;
}

function withMailQuery(config, { scheme }) {
  return withAndroidManifest(config, (cfg) => {
    addMailQuery(cfg.modResults.manifest, scheme);
    return cfg;
  });
}

module.exports = withMailQuery;
module.exports.addMailQuery = addMailQuery;
