export const settingDefaults = {
  theme: "system",
  chatHaptics: true,
  inAppNotifications: true,
  preloadChats: true,
};

// normalizes settings
export function normalizeSettings(value) {
  const theme = ["system", "light", "dark"].includes(value?.theme)
    ? value.theme
    : settingDefaults.theme;
  return {
    theme,
    chatHaptics: value?.chatHaptics !== false,
    inAppNotifications: value?.inAppNotifications !== false,
    preloadChats: value?.preloadChats !== false,
  };
}

// checks whether the active theme uses dark colors
export function isDarkTheme(theme, systemTheme) {
  return theme === "dark" || (theme === "system" && systemTheme === "dark");
}
