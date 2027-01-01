import GroupRolePicker from "../../../../components/chat-info/GroupRolePicker";
import AttachmentPreviewList from "../../../../components/chat-info/AttachmentPreviewList";
import MediaViewerModal from "../../../../components/chat/MediaViewerModal";
import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import AppIcon from "../../../../components/AppIcon";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Button,
  Surface,
  useTheme,
} from "react-native-paper";

import { API_URL } from "../../../../constants/API";
import {
  pickDocumentFromDevice,
  pickMediaFromGallery,
} from "../../../../services/attachmentService";
import {
  uploadAttachmentToCloudinary,
  useMediaUploadBusy,
} from "../../../../services/mediaService";
import { getItem } from "../../../../utils/storage";

const NOTICES_PAGE_SIZE = 5;

function mergeNoticesById(existing, incoming) {
  const seen = new Set(existing.map((n) => String(n.noticeId)));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(String(item.noticeId))) {
      seen.add(String(item.noticeId));
      merged.push(item);
    }
  }
  return merged;
}

// notices screen
export default function NoticesPage() {
  const mediaBusy = useMediaUploadBusy();
  const { id, itemId } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const { colors } = theme;

  const [notices, setNotices] = useState([]);
  const visibleNotices = itemId
    ? notices.filter((item) => String(item.noticeId) === String(itemId))
    : notices;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [mediaViewer, setMediaViewer] = useState(null);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);

  // Create Notice Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [roleToken, setRoleToken] = useState(null);
  const [roleId, setRoleId] = useState(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [posting, setPosting] = useState(false);

  // loads notices and the member’s group role
  const loadNoticesAndRole = useCallback(async () => {
    if (!id) return;
    const reqId = ++requestIdRef.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    try {
      const storedSession = await getItem("user_session");
      if (reqId !== requestIdRef.current) return;
      const session = JSON.parse(storedSession || "{}");
      const token = session.token;
      setRoleToken(token);
      const currentUserId = session.userId || session.user?.userId;
      if (!token) return;

      const noticesUrl = itemId
        ? `${API_URL}/api/chats/${id}/notices?itemId=${encodeURIComponent(String(itemId))}`
        : `${API_URL}/api/chats/${id}/notices?limit=${NOTICES_PAGE_SIZE}&offset=0`;

      const [noticesRes, membersRes] = await Promise.all([
        fetchWithDatabaseRetry(noticesUrl, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${id}/members`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (reqId !== requestIdRef.current) return;

      if (noticesRes.ok) {
        const data = await noticesRes.json();
        const incoming = data.notices || [];
        setNotices(incoming);
        setOffset(incoming.length);
        setHasMore(!itemId && Boolean(data.hasMore) && incoming.length > 0);
      }

      if (membersRes.ok) {
        const mData = await membersRes.json();
        const me = (mData.members || []).find(
          (m) => String(m.userId) === String(currentUserId),
        );
        setIsAdmin(me?.role === "ADMIN");
      }
    } catch (err) {
      console.error("Load notices error:", err);
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [id, itemId]);

  const loadMoreNotices = useCallback(async () => {
    if (
      !id ||
      itemId ||
      loading ||
      refreshing ||
      loadingMore ||
      loadingMoreRef.current ||
      !hasMore
    ) {
      return;
    }
    const reqId = requestIdRef.current;
    loadingMoreRef.current = true;
    try {
      setLoadingMore(true);
      const storedSession = await getItem("user_session");
      if (reqId !== requestIdRef.current) return;
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token || reqId !== requestIdRef.current) return;

      const res = await fetchWithDatabaseRetry(
        `${API_URL}/api/chats/${id}/notices?limit=${NOTICES_PAGE_SIZE}&offset=${offset}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (reqId !== requestIdRef.current) return;

      if (res.ok) {
        const data = await res.json();
        const incoming = data.notices || [];
        setNotices((prev) => mergeNoticesById(prev, incoming));
        setOffset((prev) => prev + incoming.length);
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
      }
    } catch (err) {
      console.error("Load more notices error:", err);
    } finally {
      if (reqId === requestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [id, itemId, loading, refreshing, loadingMore, hasMore, offset]);

  useFocusEffect(
    useCallback(() => {
      loadNoticesAndRole();
    }, [loadNoticesAndRole]),
  );

  // picks document
  const handlePickDocument = async () => {
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) {
        setAttachments((prev) => [...prev, picked]);
      }
    } catch (err) {
      Alert.alert("File Error", err.message || "Could not pick file.");
    }
  };

  // picks media
  const handlePickMedia = async () => {
    try {
      const picked = await pickMediaFromGallery();
      if (picked) {
        setAttachments((prev) => [...prev, picked]);
      }
    } catch (err) {
      Alert.alert("Media Error", err.message || "Could not pick media.");
    }
  };

  const removeAttachmentAt = (idx) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  // uploads attachments before posting the notice
  const handlePublishNotice = async () => {
    if (!title.trim() || !content.trim()) {
      Alert.alert("Validation", "Title and content are required.");
      return;
    }

    try {
      setPosting(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;

      const uploadedAttachments = [];
      for (const item of attachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${id}/notices`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: title.trim(),
          roleId,
          content: content.trim(),
          attachments: uploadedAttachments,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to publish notice.");
      }

      setModalVisible(false);
      setTitle("");
      setRoleId(null);
      setContent("");
      setAttachments([]);
      loadNoticesAndRole();
    } catch (err) {
      Alert.alert("Error", err.message || "Could not create notice.");
    } finally {
      setPosting(false);
    }
  };

  const formatDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString([], {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const renderNoticeItem = ({ item }) => (
    <Surface
      elevation={2}
      style={[
        styles.noticeCard,
        {
          backgroundColor: colors.surface,
          borderLeftColor: colors.primary,
        },
      ]}
    >
      <View style={styles.cardTopRow}>
        <View
          style={[
            styles.badge,
            { backgroundColor: colors.primaryContainer },
          ]}
        >
          <AppIcon
            name="megaphone"
            size={13}
            color={colors.onPrimaryContainer}
          />
          <Text
            style={[
              styles.badgeText,
              { color: colors.onPrimaryContainer },
            ]}
          >
            ANNOUNCEMENT
          </Text>
        </View>

        <Text
          style={[
            styles.dateText,
            { color: colors.onSurfaceVariant },
          ]}
        >
          {formatDate(item.createdAt)}
        </Text>
      </View>

      <Text style={[styles.cardTitle, { color: colors.onSurface }]}>
        {item.title}
      </Text>

      <Text style={[styles.cardBody, { color: colors.onSurfaceVariant }]}>
        {item.content}
      </Text>

      <AttachmentPreviewList
        attachments={item.attachments}
        onOpenImage={setMediaViewer}
        onOpenVideo={setMediaViewer}
      />

      {!!item.createdBy && (
        <Text
          style={[
            styles.authorText,
            { color: colors.onSurfaceVariant },
          ]}
        >
          Posted by {item.createdBy}
        </Text>
      )}
    </Surface>
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: "Notices & Announcements",
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
          headerRight: () =>
            isAdmin ? (
              <Button compact mode="text" onPress={() => setModalVisible(true)}>
                + New
              </Button>
            ) : null,
        }}
      />

      {loading ? (
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={visibleNotices}
          keyExtractor={(item, idx) => String(item.noticeId ?? idx)}
          renderItem={renderNoticeItem}
          style={[styles.container, { backgroundColor: colors.background }]}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadNoticesAndRole();
              }}
              tintColor={colors.primary}
            />
          }
          onEndReached={loadMoreNotices}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            itemId ? (
              <Button onPress={() => router.setParams({ itemId: "" })}>
                View all notices
              </Button>
            ) : null
          }
          ListEmptyComponent={
            itemId ? (
              <Text style={{ color: colors.onSurface }}>
                This notice is unavailable.
              </Text>
            ) : (
              <View style={styles.emptyBox}>
                <AppIcon
                  name="megaphone-outline"
                  size={48}
                  color={colors.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colors.onBackground }]}
                >
                  No Notices Yet
                </Text>
                <Text
                  style={[styles.emptyBody, { color: colors.onSurfaceVariant }]}
                >
                  Important announcements and notices shared in this group will
                  appear here.
                </Text>
                {isAdmin && (
                  <Button
                    mode="contained"
                    style={{ marginTop: 18 }}
                    onPress={() => setModalVisible(true)}
                  >
                    Create First Notice
                  </Button>
                )}
              </View>
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : null
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      )}

      {mediaViewer && (
        <MediaViewerModal
          visible
          mediaUrl={mediaViewer.url}
          resolvedUri={mediaViewer.resolvedUri || ""}
          mediaType={mediaViewer.type === "video" ? "video" : "image"}
          fileName={mediaViewer.fileName}
          aspectRatio={mediaViewer.aspectRatio || undefined}
          onClose={() => setMediaViewer(null)}
        />
      )}

      {/* CREATE NOTICE MODAL */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !posting && setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View
            style={[styles.modalContent, { backgroundColor: colors.surface }]}
          >
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                New Notice & Announcement
              </Text>
              <GroupRolePicker
                chatId={id}
                token={roleToken}
                enabled={modalVisible}
                value={roleId}
                onChange={setRoleId}
              />
              <TextInput
                placeholder="Title"
                placeholderTextColor={colors.onSurfaceVariant}
                value={title}
                onChangeText={setTitle}
                style={[
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
              <TextInput
                placeholder="Announcement details..."
                placeholderTextColor={colors.onSurfaceVariant}
                value={content}
                onChangeText={setContent}
                multiline
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor: colors.outline,
                    height: 100,
                    textAlignVertical: "top",
                  },
                ]}
              />

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="file-document-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || posting}
                  onPress={handlePickDocument}
                >
                  Attach File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || posting}
                  onPress={handlePickMedia}
                >
                  Photo / Video
                </Button>
              </View>

              {attachments.length > 0 && (
                <View style={styles.selectedFilesBox}>
                  {attachments.map((file, idx) => (
                    <View
                      key={`${file.name}-${idx}`}
                      style={[
                        styles.selectedFileChip,
                        { backgroundColor: colors.secondaryContainer },
                      ]}
                    >
                      <AppIcon
                        name="attach"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.selectedFileText,
                          { color: colors.onSecondaryContainer },
                        ]}
                      >
                        {file.name}
                      </Text>
                      <Pressable onPress={() => removeAttachmentAt(idx)}>
                        <AppIcon
                          name="close-circle"
                          size={17}
                          color={colors.onSecondaryContainer}
                        />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.modalButtons}>
                <Button
                  disabled={posting}
                  onPress={() => setModalVisible(false)}
                >
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={posting}
                  disabled={posting}
                  onPress={handlePublishNotice}
                >
                  Publish
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  footerLoader: { paddingVertical: 12, alignItems: "center" },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 70,
    paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 19, fontWeight: "700", marginTop: 14 },
  emptyBody: {
    fontSize: 14,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },
  noticeCard: {
    borderRadius: 14,
    borderLeftWidth: 4,
    padding: 16,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: { fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  dateText: { fontSize: 12, fontWeight: "500" },
  cardTitle: { fontSize: 19, fontWeight: "700", lineHeight: 25 },
  cardBody: { fontSize: 15, lineHeight: 22, marginTop: 8 },
  authorText: { fontSize: 12, fontWeight: "500", marginTop: 12 },
  attachBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  selectedFilesBox: {
    marginTop: 10,
    gap: 6,
  },
  selectedFileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  selectedFileText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    borderRadius: 14,
    padding: 20,
    maxHeight: "88%",
  },
  modalTitle: { fontSize: 18, fontWeight: "700", marginBottom: 14 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 14,
  },
});