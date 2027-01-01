import {
  isValidElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Portal, Surface } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { placeMenu } from "../utils/menuPlacement.mjs";

// anchored menu component
export default function AnchoredMenu({
  anchor,
  visible,
  onDismiss,
  contentStyle,
  width = 216,
  dimmed = false,
  children,
}) {
  const trigger = useRef(null);
  const element = isValidElement(anchor);
  return (
    <>
      {element && (
        <View ref={trigger} collapsable={false}>
          {anchor}
        </View>
      )}
      {visible && (
        <MenuOverlay
          trigger={element ? trigger : null}
          coordinates={element ? null : anchor}
          onDismiss={onDismiss}
          contentStyle={contentStyle}
          width={width}
          dimmed={dimmed}
        >
          {children}
        </MenuOverlay>
      )}
    </>
  );
}

// menu overlay component
function MenuOverlay({
  trigger,
  coordinates,
  onDismiss,
  contentStyle,
  width,
  dimmed,
  children,
}) {
  const viewport = useRef(null);
  const [frame, setFrame] = useState(null);
  const [height, setHeight] = useState(800);
  const window = useWindowDimensions();
  // measure the trigger and overlay in the same window coordinate space
  const measure = useCallback(() => {
    viewport.current?.measureInWindow((x, y, width, height) => {
      if (width <= 0 || height <= 0) return;
      const position = (left, top, triggerWidth, triggerHeight) =>
        setFrame({
          viewport: { width, height },
          anchor: {
            x: left - x,
            y: top - y,
            width: triggerWidth,
            height: triggerHeight,
          },
        });
      if (trigger) trigger.current?.measureInWindow(position);
      else if (coordinates)
        position(
          coordinates.x,
          coordinates.y,
          coordinates.width || 0,
          coordinates.height || 0,
        );
    });
  }, [coordinates, trigger]);

  useEffect(() => {
    const frameId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frameId);
  }, [measure, window.width, window.height]);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onDismiss();
      return true;
    });
    return () => back.remove();
  }, [onDismiss]);

  const menuWidth = frame
    ? Math.min(width, Math.max(0, frame.viewport.width - 16))
    : 0;
  const position =
    frame && placeMenu(frame.anchor, frame.viewport, menuWidth, height);

  return (
    <Portal>
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
        <Pressable
          accessibilityLabel="Dismiss menu"
          onPress={onDismiss}
          style={[StyleSheet.absoluteFill, dimmed && styles.dimmed]}
        />
        <SafeAreaView pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <View
            ref={viewport}
            collapsable={false}
            pointerEvents="box-none"
            onLayout={measure}
            style={styles.viewport}
          >
            {position && (
              <Surface
                elevation={3}
                style={[
                  styles.menu,
                  {
                    width: menuWidth,
                    left: position.left,
                    top: position.top,
                  },
                  contentStyle,
                ]}
              >
                <ScrollView
                  bounces={false}
                  keyboardShouldPersistTaps="handled"
                  onContentSizeChange={(_, contentHeight) =>
                    setHeight(contentHeight)
                  }
                  style={{ maxHeight: position.maxHeight }}
                  contentContainerStyle={styles.content}
                  showsVerticalScrollIndicator={false}
                  showsHorizontalScrollIndicator={false}
                >
                  {children}
                </ScrollView>
              </Surface>
            )}
          </View>
        </SafeAreaView>
      </View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1 },
  dimmed: { backgroundColor: "rgba(0,0,0,0.5)" },
  menu: { position: "absolute", borderRadius: 12 },
  content: { paddingVertical: 8 },
});
