// App Review (2.5.4): only declare background modes the app really uses. The
// CallKeep plugin force-adds "voip", but we never register for PushKit pushes
// and we don't use background fetch, so remove them after all other plugins run.
const { withInfoPlist } = require("expo/config-plugins");

module.exports = (config) =>
  withInfoPlist(config, (cfg) => {
    const modes = cfg.modResults.UIBackgroundModes;
    if (Array.isArray(modes)) {
      cfg.modResults.UIBackgroundModes = modes.filter((m) => m !== "voip" && m !== "fetch");
    }
    return cfg;
  });
