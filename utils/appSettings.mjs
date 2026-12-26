export const settingDefaults = {
  theme: "system",
  chatHaptics: true,
  inAppNotifications: true,
  preloadChats: true,
};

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

export function isDarkTheme(theme, systemTheme) {
  return theme === "dark" || (theme === "system" && systemTheme === "dark");
}
