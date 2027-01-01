import * as FileSystem from "expo-file-system/legacy";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { API_URL } from "../constants/API";
import { getProxyMediaUrl } from "../utils/mediaUtils";
import { closePdfViewer, subscribePdfViewer } from "../utils/pdfViewerBus";
import { getItem } from "../utils/storage";
import AppIcon from "./AppIcon";

function hashString(input) {
  let hash = 0;
  const str = String(input || "");
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function getSafePdfName(fileName, mimeType) {
  const base = String(fileName || "document.pdf")
    .split("?")[0]
    .split("#")[0]
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!base) return "document.pdf";
  if (/\.[a-zA-Z0-9]{2,5}$/.test(base)) return base;
  const normalized = String(mimeType || "").toLowerCase();
  const isNonPdfMime =
    normalized &&
    !normalized.includes("application/pdf") &&
    !normalized.includes("application/octet-stream");
  return isNonPdfMime ? base : `${base}.pdf`;
}

// asks our media proxy to stream PDFs inline so native renderers can open them
function ensureInlineParam(url) {
  if (!url) return "";
  const value = String(url);
  if (!value.includes("/api/media/file")) return value;
  if (/([?&])inline=1(&|$)/.test(value)) return value;
  return `${value}${value.includes("?") ? "&" : "?"}inline=1`;
}

async function getAuthToken() {
  try {
    const session = JSON.parse((await getItem("user_session")) || "null");
    return session?.token || "";
  } catch {
    return "";
  }
}

// full-screen native pdf preview hosted globally by the root layout
export default function PdfViewerModal() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [request, setRequest] = useState(null);
  const [localUri, setLocalUri] = useState("");
  const [cacheDir, setCacheDir] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorKind, setErrorKind] = useState("");
  const [androidError, setAndroidError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const forceRefreshRef = useRef(false);

  useEffect(() => {
    return subscribePdfViewer((next) => {
      setRequest(next);
      setLocalUri("");
      setCacheDir("");
      setLoading(false);
      setError("");
      setErrorKind("");
      setAndroidError("");
      forceRefreshRef.current = false;
      setRetryKey(0);
    });
  }, []);

  const visible = Boolean(request?.fileUrl);
  const displayName = request?.fileName || "Document.pdf";
  const requestMimeType = String(
    request?.mimeType || request?.fileType || "",
  ).toLowerCase();
  const proxiedUrl = request?.fileUrl
    ? ensureInlineParam(getProxyMediaUrl(request.fileUrl, request.fileName))
    : "";

  useEffect(() => {
    if (!proxiedUrl) return;
    let cancelled = false;

    async function downloadPdf() {
      setLoading(true);
      setError("");
      setErrorKind("");
      try {
        const headers = {};
        if (API_URL && proxiedUrl.startsWith(API_URL)) {
          const token = await getAuthToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        }

        if (!FileSystem.cacheDirectory) {
          throw new Error("Device cache directory is unavailable.");
        }
        const dir = `${FileSystem.cacheDirectory}chat_pdfs/`;
        await FileSystem.makeDirectoryAsync(dir, {
          intermediates: true,
        }).catch(() => {});

        const target = `${dir}${hashString(proxiedUrl)}_${getSafePdfName(displayName, requestMimeType)}`;
        const existing = await FileSystem.getInfoAsync(target);
        const forceRefresh = forceRefreshRef.current;
        forceRefreshRef.current = false;
        // unmount the previous file while the fresh download runs
        if (forceRefresh) setLocalUri("");

        if (existing.exists && existing.size > 0 && !forceRefresh) {
          if (!cancelled) {
            setLocalUri(target);
            setCacheDir(dir);
          }
          return;
        }

        // download to a partial file first so interrupted files are never reused
        const partial = `${target}.partial`;
        const result = await FileSystem.downloadAsync(proxiedUrl, partial, {
          headers,
        });
        if (result.status < 200 || result.status >= 300) {
          await FileSystem.deleteAsync(partial, { idempotent: true }).catch(
            () => {},
          );
          throw new Error(`Download failed (HTTP ${result.status}).`);
        }

        const contentType = String(
          result.headers?.["content-type"] ||
            result.headers?.["Content-Type"] ||
            "",
        ).toLowerCase();
        if (
          contentType.includes("application/json") ||
          contentType.includes("text/html")
        ) {
          await FileSystem.deleteAsync(partial, { idempotent: true }).catch(
            () => {},
          );
          throw new Error("The server did not return a PDF file.");
        }

        await FileSystem.deleteAsync(target, { idempotent: true }).catch(
          () => {},
        );
        await FileSystem.moveAsync({ from: partial, to: target });
        if (!cancelled) {
          setLocalUri(target);
          setCacheDir(dir);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || "Failed to download the PDF.");
          setErrorKind("download");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    downloadPdf();
    return () => {
      cancelled = true;
    };
  }, [proxiedUrl, displayName, requestMimeType, retryKey]);

  const handleClose = useCallback(() => {
    closePdfViewer();
  }, []);

  // android WebView cannot render raw PDFs, so hand the cached file to an external viewer
  const launchAndroidApp = useCallback(async () => {
    if (!localUri) return;
    setAndroidError("");
    try {
      const contentUri = await getContentUriAsync(localUri);
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
        type: "application/pdf",
      });
      return;
    } catch (intentError) {
      console.warn("[PdfViewer] Android viewer launch failed:", intentError);
    }

    // fall back to the share sheet when no viewer app handles the intent
    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, { mimeType: "application/pdf" });
        return;
      }
    } catch (shareError) {
      console.warn("[PdfViewer] Android share fallback failed:", shareError);
    }

    setAndroidError(
      "No PDF viewer app could open this file. Try \"Open in PDF App\" again or use Download.",
    );
  }, [localUri]);

  useEffect(() => {
    if (Platform.OS !== "android" || !localUri) return;
    launchAndroidApp();
  }, [localUri, launchAndroidApp]);

  const handleOpenExternal = useCallback(async () => {
    if (localUri) {
      try {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(localUri, {
            mimeType: "application/pdf",
            UTI: "com.adobe.pdf",
          });
          return;
        }
      } catch {
        // fall through to the browser fallback
      }
    }
    if (!proxiedUrl) return;
    try {
      await WebBrowser.openBrowserAsync(proxiedUrl, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      });
    } catch {
      try {
        await Linking.openURL(proxiedUrl);
      } catch {
        setError("Could not open this PDF externally.");
        setErrorKind("download");
      }
    }
  }, [localUri, proxiedUrl]);

  const handleDownload = useCallback(async () => {
    try {
      if (!localUri) throw new Error("The PDF is not ready to share yet.");
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, {
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
        });
        return;
      }
      await Linking.openURL(localUri);
    } catch (err) {
      setError(err?.message || "Could not share the PDF.");
      setErrorKind("download");
    }
  }, [localUri]);

  const handleRenderError = useCallback(() => {
    setErrorKind("render");
    setError(
      "This PDF could not be previewed. The file may be corrupted or password-protected.",
    );
  }, []);

  const showError = Boolean(error);
  const showIosWebView =
    Boolean(localUri) && !showError && Platform.OS === "ios";
  const showAndroidPanel =
    Boolean(localUri) && !showError && Platform.OS === "android";

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.colors.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View
          style={[
            styles.header,
            {
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.outlineVariant,
            },
          ]}
        >
          <Pressable onPress={handleClose} style={styles.iconButton}>
            <AppIcon name="close" size={24} color={theme.colors.onSurface} />
          </Pressable>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: theme.colors.onSurface }]}
          >
            {displayName}
          </Text>
          <Pressable onPress={handleOpenExternal} style={styles.iconButton}>
            <AppIcon
              name="open-in-new"
              size={22}
              color={theme.colors.onSurface}
            />
          </Pressable>
        </View>

        <View style={styles.body}>
          {loading && !localUri ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text
                style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
              >
                Loading PDF...
              </Text>
            </View>
          ) : showError ? (
            <View style={styles.center}>
              <AppIcon
                name="file-alert-outline"
                size={44}
                color={theme.colors.error}
              />
              <Text style={[styles.errorText, { color: theme.colors.error }]}>
                {error}
              </Text>
              {errorKind === "download" || errorKind === "render" ? (
                <Pressable
                  onPress={() => {
                    forceRefreshRef.current = true;
                    setLocalUri("");
                    setRetryKey((value) => value + 1);
                  }}
                  style={[
                    styles.actionButton,
                    { backgroundColor: theme.colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      { color: theme.colors.onPrimary },
                    ]}
                  >
                    Retry
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={handleOpenExternal}
                style={[
                  styles.actionButton,
                  styles.secondaryButton,
                  { borderColor: theme.colors.outline },
                ]}
              >
                <Text
                  style={[
                    styles.actionText,
                    { color: theme.colors.onSurface },
                  ]}
                >
                  Open Externally
                </Text>
              </Pressable>
            </View>
          ) : showIosWebView ? (
            <WebView
              key={`${localUri}:${retryKey}`}
              style={styles.pdf}
              source={{ uri: localUri }}
              originWhitelist={["*"]}
              allowFileAccess
              allowingReadAccessToURL={cacheDir || localUri}
              onError={handleRenderError}
              onHttpError={handleRenderError}
              startInLoadingState
              renderLoading={() => (
                <View style={styles.center}>
                  <ActivityIndicator
                    size="large"
                    color={theme.colors.primary}
                  />
                </View>
              )}
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            />
          ) : showAndroidPanel ? (
            <View style={styles.center}>
              <AppIcon
                name="file-pdf-box"
                size={44}
                color={theme.colors.primary}
              />
              <Text
                style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
              >
                This PDF opens in your device's PDF viewer app.
              </Text>
              {androidError ? (
                <Text style={[styles.errorText, { color: theme.colors.error }]}>
                  {androidError}
                </Text>
              ) : null}
              <Pressable
                onPress={launchAndroidApp}
                style={[
                  styles.actionButton,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.actionText,
                    { color: theme.colors.onPrimary },
                  ]}
                >
                  Open in PDF App
                </Text>
              </Pressable>
              <Pressable
                onPress={handleDownload}
                style={[
                  styles.actionButton,
                  styles.secondaryButton,
                  { borderColor: theme.colors.outline },
                ]}
              >
                <Text
                  style={[styles.actionText, { color: theme.colors.onSurface }]}
                >
                  Download
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.footer,
            {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.outlineVariant,
            },
          ]}
        >
          <Pressable onPress={handleOpenExternal} style={styles.footerButton}>
            <AppIcon
              name="open-in-new"
              size={18}
              color={theme.colors.primary}
            />
            <Text style={[styles.footerText, { color: theme.colors.primary }]}>
              Open Externally
            </Text>
          </Pressable>
          <Pressable onPress={handleDownload} style={styles.footerButton}>
            <AppIcon name="download" size={18} color={theme.colors.primary} />
            <Text style={[styles.footerText, { color: theme.colors.primary }]}>
              Download
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    marginHorizontal: 6,
  },
  body: {
    flex: 1,
  },
  pdf: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 12,
  },
  hint: {
    fontSize: 14,
    textAlign: "center",
  },
  errorText: {
    fontSize: 15,
    textAlign: "center",
    lineHeight: 21,
  },
  actionButton: {
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 4,
  },
  secondaryButton: {
    borderWidth: 1,
    backgroundColor: "transparent",
  },
  actionText: {
    fontSize: 15,
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    height: 56,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  footerText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
