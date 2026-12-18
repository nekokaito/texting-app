import { Platform } from "react-native";

import * as storage from "./storage";

const SESSION_KEY = "user_session";
const LOGIN_ROUTE = "/welcome";
const listeners = new Set();
let isRedirecting = false;

function decodeBase64Url(str) {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "=",
  );

  if (typeof globalThis.atob === "function") {
    return globalThis.atob(padded);
  }

  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
  let output = "";
  for (let i = 0; i < padded.length; i += 4) {
    const enc1 = chars.indexOf(padded[i]);
    const enc2 = chars.indexOf(padded[i + 1]);
    const enc3 = chars.indexOf(padded[i + 2]);
    const enc4 = chars.indexOf(padded[i + 3]);
    const chr1 = (enc1 << 2) | (enc2 >> 4);
    const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
    const chr3 = ((enc3 & 3) << 6) | enc4;
    output += String.fromCharCode(chr1);
    if (enc3 !== 64 && enc3 !== -1) output += String.fromCharCode(chr2);
    if (enc4 !== 64 && enc4 !== -1) output += String.fromCharCode(chr3);
  }
  return output;
}

export function isJwtTokenExpired(token) {
  if (!token || typeof token !== "string") return true;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  try {
    const payload = JSON.parse(decodeBase64Url(parts[1]));
    if (!payload?.exp) return false;
    return Date.now() >= payload.exp * 1000 - 10000;
  } catch {
    return false;
  }
}

export function isTokenExpiredError(status, message = "") {
  if (status === 401 || status === 403) return true;
  const text = String(message || "").toLowerCase();
  return (
    text.includes("expired") ||
    text.includes("invalid token") ||
    text.includes("jwt") ||
    text.includes("unauthorized") ||
    text.includes("token is missing")
  );
}

export function onSessionExpired(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export async function clearStoredSession() {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      window.localStorage?.removeItem(SESSION_KEY);
    } catch {}
  }

  try {
    if (typeof storage.removeItem === "function") {
      await storage.removeItem(SESSION_KEY);
    } else if (typeof storage.deleteItem === "function") {
      await storage.deleteItem(SESSION_KEY);
    } else if (typeof storage.setItem === "function") {
      await storage.setItem(SESSION_KEY, "");
    }
  } catch {}
}

// clears the expired session and redirects to sign-in
export async function handleSessionExpired(router) {
  if (isRedirecting) return;
  isRedirecting = true;

  try {
    await clearStoredSession();

    for (const cb of listeners) {
      try {
        cb();
      } catch {}
    }

    if (router && typeof router.replace === "function") {
      router.replace(LOGIN_ROUTE);
    } else if (Platform.OS === "web" && typeof window !== "undefined") {
      window.location.replace(LOGIN_ROUTE);
    }
  } finally {
    setTimeout(() => {
      isRedirecting = false;
    }, 1000);
  }
}
