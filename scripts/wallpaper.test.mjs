import assert from "node:assert/strict";
import { test } from "node:test";
import { getDefaultWallpaperColor } from "../constants/YellowTheme.js";

test("default wallpaper is pure white in light mode", () => {
  assert.equal(getDefaultWallpaperColor(false), "#FFFFFF");
});

test("default wallpaper is true AMOLED black in dark mode", () => {
  assert.equal(getDefaultWallpaperColor(true), "#000000");
});
