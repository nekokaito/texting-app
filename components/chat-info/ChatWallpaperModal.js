import AppIcon from "../AppIcon";
import {
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, useTheme } from "react-native-paper";

import { PRESET_WALLPAPERS } from "../../services/wallpaperService";

export default function ChatWallpaperModal({
  visible,
  wallpaper,
  savingWallpaper,
  onClose,
  onPickPhoto,
  onSelectPreset,
  onReset,
}) {
  const { colors, dark } = useTheme();
  const { width: windowWidth, height: windowHeight } = Dimensions.get("window");

  if (!visible) return null;

  return (
    <View
      style={[
        styles.modalOverlay,
        { width: windowWidth, height: windowHeight },
      ]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => !savingWallpaper && onClose()}
      />
      <View
        style={[
          styles.modalContent,
          {
            backgroundColor: colors.elevation?.level3 || colors.surface,
            borderColor: colors.outlineVariant,
          },
        ]}
      >
        <View style={styles.wallpaperHeaderRow}>
          <Text
            style={[
              styles.modalTitle,
              { color: colors.onSurface, marginBottom: 0 },
            ]}
          >
            Chat Wallpaper
          </Text>
          <Pressable
            hitSlop={10}
            disabled={savingWallpaper}
            onPress={onClose}
            style={styles.modalCloseIconBtn}
          >
            <AppIcon
              name="close"
              size={22}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        </View>

        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingTop: 10, paddingBottom: 6 }}
        >
          <Text
            style={{
              fontSize: 13.5,
              color: colors.onSurfaceVariant,
              marginBottom: 14,
              lineHeight: 19,
            }}
          >
            Choose a photo from your gallery or select a preset background for
            this chat.
          </Text>

          {wallpaper?.type === "image" && wallpaper?.uri ? (
            <View style={styles.wallpaperPreviewBox}>
              <Image
                source={{ uri: wallpaper.uri }}
                style={styles.wallpaperPreviewImg}
                resizeMode="cover"
              />
              <View style={styles.wallpaperPreviewTag}>
                <Text style={styles.wallpaperPreviewTagText}>Active Photo</Text>
              </View>
            </View>
          ) : null}

          <Button
            mode="contained"
            icon="image-outline"
            loading={savingWallpaper}
            disabled={savingWallpaper}
            onPress={onPickPhoto}
            style={{ marginBottom: 14 }}
          >
            Choose Photo from Gallery
          </Button>

          <Text
            style={{
              fontSize: 13,
              fontWeight: "600",
              color: colors.onSurfaceVariant,
              marginBottom: 8,
            }}
          >
            Quick Presets
          </Text>

          <View style={styles.presetGrid}>
            {PRESET_WALLPAPERS.map((preset) => {
              const isSelected =
                (preset.type === "default" && wallpaper?.type === "default") ||
                (preset.type === "color" &&
                  wallpaper?.type === "color" &&
                  wallpaper?.color === preset.color);

              return (
                <Pressable
                  key={preset.id}
                  disabled={savingWallpaper}
                  onPress={() => onSelectPreset(preset)}
                  style={[
                    styles.presetItem,
                    {
                      borderColor: isSelected
                        ? colors.primary
                        : colors.outlineVariant,
                      borderWidth: isSelected ? 2 : 1,
                    },
                  ]}
                >
                  {preset.type === "default" && !dark ? (
                    <Image
                      source={require("../../assets/images/pattern.png")}
                      style={styles.presetSwatch}
                      resizeMode="repeat"
                    />
                  ) : (
                    <View
                      style={[
                        styles.presetSwatch,
                        { backgroundColor: preset.color ?? colors.background },
                      ]}
                    />
                  )}
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 11.5,
                      fontWeight: isSelected ? "700" : "500",
                      color: colors.onSurface,
                      marginTop: 5,
                    }}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View
          style={[
            styles.modalButtons,
            {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.outlineVariant,
              paddingTop: 12,
              marginTop: 8,
            },
          ]}
        >
          {wallpaper?.type !== "default" && (
            <Button disabled={savingWallpaper} onPress={onReset}>
              Reset Default
            </Button>
          )}
          <Button
            mode="contained-tonal"
            disabled={savingWallpaper}
            onPress={onClose}
          >
            Close
          </Button>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    zIndex: 1000,
  },
  modalContent: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    maxHeight: "82%",
    overflow: "hidden",
  },
  wallpaperHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalCloseIconBtn: {
    padding: 4,
    borderRadius: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 14,
  },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
  },
  wallpaperPreviewBox: {
    height: 110,
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 12,
    position: "relative",
  },
  wallpaperPreviewImg: {
    width: "100%",
    height: "100%",
  },
  wallpaperPreviewTag: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  wallpaperPreviewTagText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  presetGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  presetItem: {
    width: "31%",
    borderRadius: 10,
    padding: 6,
    alignItems: "center",
  },
  presetSwatch: {
    width: "100%",
    height: 44,
    borderRadius: 6,
    overflow: "hidden",
  },
});
