import { Keyboard, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

export const ROLE_COLOR_SWATCHES = [
  "#6750A4",
  "#2563EB",
  "#0D9488",
  "#16A34A",
  "#D97706",
  "#DC2626",
  "#DB2777",
  "#475569",
];

export function getNoCustomRoleColor(isDark) {
  return isDark ? "#18181B" : "#111827";
}

export function getNoCustomRoleBorderColor(isDark) {
  return isDark ? "#71717A" : "transparent";
}

export function isPresetRoleColor(hex) {
  if (typeof hex !== "string") return false;
  const normalized = hex.trim().toUpperCase();
  return ROLE_COLOR_SWATCHES.some(
    (swatch) => swatch.toUpperCase() === normalized,
  );
}

export function RoleColorSwatchPicker({ value, onChange, onDismissKeyboard }) {
  const { colors } = useTheme();

  const handlePress = (swatch) => {
    Keyboard.dismiss();
    onDismissKeyboard?.();
    onChange?.(swatch);
  };

  return (
    <View style={styles.pickerRow}>
      {ROLE_COLOR_SWATCHES.map((swatch) => {
        const selected =
          typeof value === "string" &&
          value.trim().toUpperCase() === swatch.toUpperCase();
        return (
          <Pressable
            key={swatch}
            onPress={() => handlePress(swatch)}
            accessibilityRole="radio"
            accessibilityLabel={`Select color ${swatch}`}
            accessibilityState={{ selected }}
            style={[
              styles.swatchRing,
              {
                borderColor: selected ? colors.onSurface : "transparent",
              },
            ]}
          >
            <View style={[styles.swatch, { backgroundColor: swatch }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pickerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingVertical: 4,
  },
  swatchRing: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
});
