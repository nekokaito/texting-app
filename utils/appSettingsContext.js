import { createContext, useContext } from "react";
import { getItem, saveItem } from "./storage";
import { normalizeSettings, settingDefaults } from "./appSettings.mjs";

export const SettingsContext = createContext(null);
// reads settings from the app settings provider
export const useAppSettings = () => useContext(SettingsContext);

const SETTINGS_KEY = "app_settings_v1";
let current = settingDefaults;
let pendingWrites = Promise.resolve();

// loads app settings
export async function loadAppSettings() {
  const raw = await getItem(SETTINGS_KEY);
  current = normalizeSettings(raw ? JSON.parse(raw) : null);
  return current;
}

// gets app settings
export function getAppSettings() {
  return current;
}

// updates app settings
export function updateAppSettings(key, value, onSaved) {
  // serialize writes so two changes never overwrite each other
  const write = pendingWrites.then(async () => {
    const next = normalizeSettings({ ...current, [key]: value });
    await saveItem(SETTINGS_KEY, JSON.stringify(next));
    current = next;
    onSaved(next);
  });
  pendingWrites = write.catch(() => {});
  return write;
}
