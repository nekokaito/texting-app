import { StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";
import AppIcon from "../AppIcon";

// group avatar badge component
export default function GroupAvatarBadge() {
  const { colors } = useTheme();

  return (
    <View
      accessible
      accessibilityLabel="Group chat"
      pointerEvents="none"
      style={[
        styles.badge,
        {
          backgroundColor: "rgba(255, 244, 186, 0.72)",
          borderColor: colors.background,
        },
      ]}
    >
      <AppIcon name="people" size={10} color="#574600" />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
