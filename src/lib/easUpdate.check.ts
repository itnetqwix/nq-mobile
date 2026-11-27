/**
 * ponytail: assert Expo Updates is hard-disabled in native so TestFlight
 * cannot hit ErrorRecovery.crash() while we isolate launch faults.
 * Re-enable (`enabled: true` + ON_LOAD) only after a clean open is confirmed.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "../..");

const plist = fs.readFileSync(
  path.join(root, "ios/NetQwix/Supporting/Expo.plist"),
  "utf8"
);
assert.match(plist, /<key>EXUpdatesEnabled<\/key>\s*<false\/>/);
assert.match(plist, /u\.expo\.dev\/fc0cbae6-e93e-4661-8a6b-0339b19391ad/);
assert.match(plist, /<string>1\.0\.4<\/string>/);

const manifest = fs.readFileSync(
  path.join(root, "android/app/src/main/AndroidManifest.xml"),
  "utf8"
);
assert.match(manifest, /expo\.modules\.updates\.ENABLED" android:value="false"/);
assert.match(manifest, /EXPO_UPDATE_URL/);

const eas = JSON.parse(fs.readFileSync(path.join(root, "eas.json"), "utf8"));
assert.equal(eas.build.testflight?.channel, "testflight");
assert.equal(eas.build.production?.channel, "production");
assert.equal(
  eas.build.testflight?.env?.EXPO_PUBLIC_API_BASE_URL,
  "https://api-netqwix.com"
);
assert.equal(eas.build.testflight?.env?.EXPO_PUBLIC_APP_ENV, "production");
assert.equal(eas.build.testflight?.environment, "production");

const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
assert.equal(app.expo.updates?.url?.includes("u.expo.dev"), true);
assert.equal(app.expo.runtimeVersion, "1.0.4");
assert.equal(app.expo.updates?.enabled, false);
assert.equal(app.expo.updates?.checkAutomatically, "NEVER");

console.log("easUpdate.check.ts: ok");
