const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = ({ config }) => {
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
