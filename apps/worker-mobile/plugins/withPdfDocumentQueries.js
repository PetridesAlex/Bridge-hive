/**
 * Android 11+ package visibility: declare PDF view/share intents so invoice
 * View/Share can resolve a viewer or share target in a release APK.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const VIEW_PDF = {
  action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
  data: [{ $: { 'android:mimeType': 'application/pdf' } }],
};

const SEND_PDF = {
  action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
  data: [{ $: { 'android:mimeType': 'application/pdf' } }],
};

function intentKey(intent) {
  const action = intent?.action?.[0]?.$?.['android:name'] ?? '';
  const mime = intent?.data?.[0]?.$?.['android:mimeType'] ?? '';
  return `${action}|${mime}`;
}

function withPdfDocumentQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    if (!manifest.queries) {
      manifest.queries = [{}];
    }
    if (!manifest.queries[0]) {
      manifest.queries[0] = {};
    }
    const queries = manifest.queries[0];
    queries.intent = queries.intent ?? [];
    const existing = new Set(queries.intent.map(intentKey));
    for (const intent of [VIEW_PDF, SEND_PDF]) {
      if (!existing.has(intentKey(intent))) {
        queries.intent.push(intent);
      }
    }
    return cfg;
  });
}

module.exports = withPdfDocumentQueries;
