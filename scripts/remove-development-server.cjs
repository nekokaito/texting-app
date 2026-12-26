/* global __dirname */

const { createHash } = require("node:crypto");
const {
  existsSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const flag = "EXPO_PUBLIC_DEVELOPMENT_SERVER";
const configPath = join(root, "app.config.js");
const demoFiles = [
  "components/DevelopmentServerGate.js",
  "utils/developmentServer.js",
  "utils/developmentServer.test.mjs",
  "scripts/remove-development-server.test.mjs",
];

// replaces a marked section of the project source
function replaceSection(source, section, replacement, file) {
  if (!source.includes(section)) {
    throw new Error(`The development server section in ${file} has changed.`);
  }
  return source.replace(section, replacement);
}

// reads a project file before cleanup
function readSource(file) {
  return readFileSync(join(root, file), "utf8");
}

// cleans layout
function cleanLayout(source) {
  if (!source.includes("DevelopmentServerGate")) return source;
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const gate = [
    "export default function RootLayout() {",
    "  return (",
    "    <DevelopmentServerGate>",
    "      <AppNavigation />",
    "    </DevelopmentServerGate>",
    "  );",
    "}",
    "",
    "function AppNavigation() {",
  ].join(newline);
  const layout = replaceSection(
    source,
    gate,
    "export default function RootLayout() {",
    "app/_layout.js",
  );
  return replaceSection(
    layout,
    'import DevelopmentServerGate from "../components/DevelopmentServerGate";' +
      newline,
    "",
    "app/_layout.js",
  );
}

// cleans api
function cleanApi(source) {
  if (!source.includes("setApiUrl")) return source;
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const setter = [
    "",
    "",
    "export function setApiUrl(url) {",
    "  API_URL = url;",
    "}",
  ].join(newline);
  return replaceSection(source, setter, "", "constants/API.js").replace(
    "export let API_URL",
    "export const API_URL",
  );
}

// cleans build profiles
function cleanBuildProfiles(source) {
  const config = JSON.parse(source);
  let changed = false;
  for (const profile of Object.values(config.build)) {
    if (!Object.hasOwn(profile.env ?? {}, flag)) continue;
    delete profile.env[flag];
    if (!Object.keys(profile.env).length) delete profile.env;
    changed = true;
  }
  if (!changed) return source;
  const formatted = JSON.stringify(config, null, 2) + "\n";
  return source.includes("\r\n")
    ? formatted.replaceAll("\n", "\r\n")
    : formatted;
}

// removes development server
function removeDevelopmentServer() {
  // check for unrelated expo config edits before deleting the demo-only file
  const hasConfig = existsSync(configPath);
  if (hasConfig) {
    const hash = createHash("sha256")
      .update(readFileSync(configPath, "utf8").replaceAll("\r\n", "\n"))
      .digest("hex");
    if (
      hash !==
      "5969d01545baf57c2527b72730f03bf7289fc7de5e9f4a69b3a8d3572b2bbd3d"
    ) {
      throw new Error(
        "app.config.js has changed. Review its changes before removing the development server configuration.",
      );
    }
  }

  const edits = [
    ["app/_layout.js", cleanLayout],
    ["constants/API.js", cleanApi],
    ["eas.json", cleanBuildProfiles],
  ].map(([file, clean]) => {
    const source = readSource(file);
    return { file, source, updated: clean(source) };
  });

  for (const { file, source, updated } of edits) {
    if (source !== updated) writeFileSync(join(root, file), updated);
  }
  if (hasConfig) unlinkSync(configPath);
  for (const file of demoFiles) {
    const path = join(root, file);
    if (existsSync(path)) unlinkSync(path);
  }
  console.log("Development server cleanup complete.");
}

try {
  removeDevelopmentServer();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
