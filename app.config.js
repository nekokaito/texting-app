// expo app and build settings
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = ({ config, projectRoot }) => {
  // use the eas file variable or a firebase config in the project root
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (existsSync(join(projectRoot, "google-services.json"))
      ? "./google-services.json"
      : undefined);
  if (googleServicesFile) {
    config.android = { ...config.android, googleServicesFile };
  }

  if (process.env.EXPO_PUBLIC_DEVELOPMENT_SERVER !== "true") return config;

  config.ios = {
    ...config.ios,
    infoPlist: {
      ...config.ios?.infoPlist,
      NSLocalNetworkUsageDescription:
        "Connect to your development server on the local network.",
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: Object.fromEntries(
          [
            "10.0.0.0/8",
            "127.0.0.0/8",
            "169.254.0.0/16",
            "172.16.0.0/12",
            "192.168.0.0/16",
          ].map((network) => [
            network,
            { NSExceptionAllowsInsecureHTTPLoads: true },
          ]),
        ),
      },
    },
  };

  return withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      mod.modResults,
    );
    application.$["android:usesCleartextTraffic"] = "true";
    return mod;
  });
};
