// light and dark theme colors
export const brandYellow = "#F5DF25";
export const onBrandYellow = "#101110";

// gets default wallpaper color
export const getDefaultWallpaperColor = (dark) =>
  dark ? "#000000" : "#FFFFFF";

export const lightYellowColors = {
  primary: "#665B00",
  onPrimary: "#FFFFFF",
  primaryContainer: brandYellow,
  onPrimaryContainer: onBrandYellow,
  inversePrimary: brandYellow,
  secondary: "#645F42",
  onSecondary: "#FFFFFF",
  secondaryContainer: "#EBE4BE",
  onSecondaryContainer: "#201C08",
  tertiary: "#D84315",
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#FFDBD0",
  onTertiaryContainer: "#4E1605",
  surfaceVariant: "#E9E3D0",
  onSurfaceVariant: "#494638",
  outline: "#7A7666",
  outlineVariant: "#CDC7B5",
  elevation: {
    level0: "transparent",
    level1: "#FCFAEE",
    level2: "#F9F6E6",
    level3: "#F6F3E0",
    level4: "#F4F1DD",
    level5: "#F1EED7",
  },
};

export const darkYellowColors = {
  background: "#000000",
  surface: "#000000",
  primary: brandYellow,
  onPrimary: onBrandYellow,
  primaryContainer: "#4D4500",
  onPrimaryContainer: "#FFED75",
  inversePrimary: lightYellowColors.primary,
  secondary: "#CEC7A3",
  onSecondary: "#343016",
  secondaryContainer: "#000000",
  onSecondaryContainer: "#EBE4BE",
  tertiary: "#FF6E40",
  onTertiary: "#4E1605",
  tertiaryContainer: "#4A1E12",
  onTertiaryContainer: "#FFAB91",
  surfaceVariant: "#000000",
  onSurfaceVariant: "#CDC7B5",
  outline: "#969180",
  outlineVariant: "#494638",
  elevation: {
    level0: "transparent",
    level1: "#000000",
    level2: "#000000",
    level3: "#000000",
    level4: "#000000",
    level5: "#000000",
  },
};
