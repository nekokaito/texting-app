import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { API_URL } from "../constants/API";
import { getProxyMediaUrl } from "../utils/mediaUtils";
import { closePdfViewer, subscribePdfViewer } from "../utils/pdfViewerBus";
import { getItem } from "../utils/storage";
import AppIcon from "./AppIcon";

// asks our media proxy to stream PDFs inline for the web preview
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

// web fallback: fetches the pdf with auth into a blob and embeds it in an iframe
export default function PdfViewerModal() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [request, setRequest] = useState(null);
  const [blobUrl, setBlobUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    return subscribePdfViewer((next) => {
      setRequest(next);
      setError("");
      setRetryKey(0);
    });
  }, []);

  const visible = Boolean(request?.fileUrl);
  const displayName = request?.fileName || "Document.pdf";
  const previewUrl = request?.fileUrl
    ? ensureInlineParam(getProxyMediaUrl(request.fileUrl, request.fileName))
    : "";

  // iframes cannot send Authorization headers, so authenticated proxy files go through a blob
  useEffect(() => {
    if (!visible || !previewUrl) {
      setBlobUrl("");
      setError("");
      setLoading(false);
      return;
    }
    let cancelled = false;
    let objectUrl = "";
    setLoading(true);
    setError("");
    setBlobUrl("");

    async function load() {
      try {
        if (!API_URL || !previewUrl.startsWith(API_URL)) {
          if (!cancelled) setBlobUrl(previewUrl);
          return;
        }
        const headers = {};
        const token = await getAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;

        const response = await fetch(previewUrl, { headers });
        if (!response.ok) {
          throw new Error(`Download failed (HTTP ${response.status}).`);
        }
        const blob = await response.blob();
        const type = String(blob?.type || "").toLowerCase();
        if (type.includes("application/json") || type.includes("text/html")) {
          throw new Error("The server did not return a PDF file.");
        }
        if (cancelled) return;
        // the proxy may stream generic bytes; only then assume PDF for the iframe
        const normalizedBlob =
          !blob.type || blob.type === "application/octet-stream"
            ? new Blob([blob], { type: "application/pdf" })
            : blob;
        objectUrl = URL.createObjectURL(normalizedBlob);
        setBlobUrl(objectUrl);
      } catch (err) {
        if (!cancelled) setError(err?.message || "Failed to load the PDF.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [visible, previewUrl, retryKey]);

  const handleClose = useCallback(() => {
    closePdfViewer();
  }, []);

  const openInNewTab = useCallback(() => {
    if (!blobUrl) return;
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  }, [blobUrl]);

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleClose}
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
          <Pressable
            onPress={openInNewTab}
            disabled={!blobUrl}
            style={[styles.iconButton, !blobUrl && styles.disabledIcon]}
          >
            <AppIcon
              name="open-in-new"
              size={22}
              color={theme.colors.onSurface}
            />
          </Pressable>
        </View>

        <View style={styles.body}>
          {!visible || !previewUrl ? (
            <View style={styles.center}>
              <Text
                style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
              >
                No PDF selected.
              </Text>
            </View>
          ) : error ? (
            <View style={styles.center}>
              <AppIcon
                name="file-alert-outline"
                size={44}
                color={theme.colors.error}
              />
              <Text style={[styles.errorText, { color: theme.colors.error }]}>
                {error}
              </Text>
              <Pressable
                onPress={() => setRetryKey((value) => value + 1)}
                style={[
                  styles.actionButton,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Text
                  style={[styles.actionText, { color: theme.colors.onPrimary }]}
                >
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : loading || !blobUrl ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text
                style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
              >
                Loading PDF...
              </Text>
            </View>
          ) : (
            <iframe
              src={blobUrl}
              title={displayName}
              style={styles.frame}
            />
          )}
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
          <Pressable
            onPress={openInNewTab}
            disabled={!blobUrl}
            style={[styles.footerButton, !blobUrl && styles.disabledIcon]}
          >
            <AppIcon
              name="open-in-new"
              size={18}
              color={
                blobUrl ? theme.colors.primary : theme.colors.onSurfaceVariant
              }
            />
            <Text
              style={[
                styles.footerText,
                {
                  color: blobUrl
                    ? theme.colors.primary
                    : theme.colors.onSurfaceVariant,
                },
              ]}
            >
              Open in New Tab
            </Text>
          </Pressable>
          <Text
            style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
          >
            If the preview is blocked, open it in a new tab.
          </Text>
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
  disabledIcon: {
    opacity: 0.4,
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
  frame: {
    width: "100%",
    height: "100%",
    borderWidth: 0,
    backgroundColor: "#ffffff",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 12,
  },
  hint: {
    fontSize: 13,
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
  actionText: {
    fontSize: 15,
    fontWeight: "600",
  },
  footer: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
  },
  footerText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
