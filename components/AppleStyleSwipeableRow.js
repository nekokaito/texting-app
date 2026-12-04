import Colors from "../constants/Colors";
import { Ionicons } from "@expo/vector-icons";
import React, { useRef } from "react";
import { Alert, I18nManager, StyleSheet, Text, View } from "react-native";
import { LegacyRectButton } from "react-native-gesture-handler";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";

function RightAction({ text, color, x, progress, onPress }) {
  const animatedStyle = useAnimatedStyle(() => {
    const translateX = interpolate(progress.value, [0, 1], [x, 0]);
    return {
      transform: [{ translateX }],
    };
  });

  return (
    <Animated.View style={[{ flex: 1 }, animatedStyle]}>
      <LegacyRectButton
        style={[styles.rightAction, { backgroundColor: color }]}
        onPress={onPress}
      >
        <Ionicons
          name={text === "More" ? "ellipsis-horizontal" : "archive"}
          size={24}
          color="#fff"
          style={{ paddingTop: 10 }}
        />
        <Text style={styles.actionText}>{text}</Text>
      </LegacyRectButton>
    </Animated.View>
  );
}

export default function AppleStyleSwipeableRow({ children }) {
  const swipeableRowRef = useRef(null);

  const close = () => {
    swipeableRowRef.current?.close();
  };

  const handlePress = (text) => {
    close();
    Alert.alert(text);
  };

  const renderRightActions = (progress) => (
    <View
      style={{
        width: 192,
        flexDirection: I18nManager.isRTL ? "row-reverse" : "row",
      }}
    >
      <RightAction
        text="More"
        color="#C8C7CD"
        x={192}
        progress={progress}
        onPress={() => handlePress("More")}
      />
      <RightAction
        text="Archive"
        color={Colors.muted}
        x={128}
        progress={progress}
        onPress={() => handlePress("Archive")}
      />
    </View>
  );

  return (
    <ReanimatedSwipeable
      ref={swipeableRowRef}
      friction={2}
      enableTrackpadTwoFingerGesture
      rightThreshold={40}
      renderRightActions={renderRightActions}
      onSwipeableOpen={(direction) => {
        console.log(`Opening swipeable from the ${direction}`);
      }}
      onSwipeableClose={(direction) => {
        console.log(`Closing swipeable to the ${direction}`);
      }}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  actionText: {
    color: "white",
    fontSize: 16,
    backgroundColor: "transparent",
    padding: 10,
  },

  rightAction: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
});
