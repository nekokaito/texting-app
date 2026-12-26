import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import AppIcon from "./AppIcon";

// profile avatar component
export default function ProfileAvatar({ picture, initials, size = 64 }) {
  const { colors } = useTheme();
  const [progress] = useState(() => new Animated.Value(0));

  // replay the ring as the profile comes into focus
  useFocusEffect(
    useCallback(() => {
      progress.setValue(0);
      const animation = Animated.timing(progress, {
        toValue: 1,
        duration: 2400,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      });
      animation.start();
      return () => animation.stop();
    }, [progress]),
  );

  const frame = size + 10;
  const ringShape = { borderRadius: frame / 2 };
  const avatarShape = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={[styles.center, { width: frame, height: frame }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          ringShape,
          {
            borderColor: colors.primary,
            opacity: progress.interpolate({
              inputRange: [0, 0.65, 1],
              outputRange: [0.2, 0.2, 1],
            }),
          },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          ringShape,
          {
            borderTopColor: colors.primary,
            borderRightColor: colors.primary,
            opacity: progress.interpolate({
              inputRange: [0, 0.65, 1],
              outputRange: [1, 1, 0],
            }),
            transform: [
              {
                rotate: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0deg", "360deg"],
                }),
              },
            ],
          },
        ]}
      />
      {picture ? (
        <Image source={{ uri: picture }} style={avatarShape} />
      ) : (
        <View
          style={[
            styles.center,
            avatarShape,
            { backgroundColor: colors.primaryContainer },
          ]}
        >
          {initials ? (
            <Text
              style={{
                color: colors.onPrimaryContainer,
                fontSize: size * 0.34,
                fontWeight: "700",
              }}
            >
              {initials}
            </Text>
          ) : (
            <AppIcon
              name="account-outline"
              size={size * 0.4}
              color={colors.onPrimaryContainer}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  ring: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: "transparent",
  },
});
