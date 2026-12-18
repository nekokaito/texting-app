import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { darkYellowColors } from "../constants/YellowTheme.js";

// Run the production style factory without loading the Android runtime.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "react-native") {
      return nextResolve(
        'data:text/javascript,export const Platform = { OS: "android" }; export const StyleSheet = { create: styles => styles };',
        context,
      );
    }
    if (specifier === "../constants/YellowTheme") {
      return nextResolve("../constants/YellowTheme.js", context);
    }
    return nextResolve(specifier, context);
  },
});

const { createChatStyles } = await import("../styles/chatStyles.js").finally(
  () => hooks.deregister(),
);
const styles = createChatStyles({ dark: true, colors: darkYellowColors });

test("Android chat labels use an explicit typeface for measurement and rendering", () => {
  for (const label of [
    styles.headerLoading,
    styles.headerStatus,
    styles.statusText,
    styles.chatActivityNoticeText,
    styles.messageTime,
  ]) {
    assert.equal(label.fontFamily, "sans-serif");
  }
  assert.equal(styles.statusText.alignSelf, "stretch");
});

test("wallpaper notice padding belongs to the container so text can wrap", () => {
  assert.ok(styles.chatActivityNotice.paddingHorizontal > 0);
  assert.equal(styles.chatActivityNoticeText.paddingHorizontal, undefined);
  assert.equal(styles.chatActivityNoticeText.height, undefined);
});
