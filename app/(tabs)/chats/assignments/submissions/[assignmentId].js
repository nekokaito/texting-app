import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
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

import AppIcon from "../../../../../components/AppIcon";
import AttachmentPreviewList from "../../../../../components/chat-info/AttachmentPreviewList";
import MediaViewerModal from "../../../../../components/chat/MediaViewerModal";
import {
  getAssignmentSubmissions,
  rejectAssignmentSubmission,
} from "../../../../../services/chatService";
import { getWorkTerm } from "../../../../../utils/groupTerminology.mjs";
import { getItem } from "../../../../../utils/storage";

const SUBMISSIONS_PAGE_SIZE = 10;

function mergeSubmissionsById(existing, incoming) {
  const seen = new Set(existing.map((s) => String(s.submissionId)));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(String(item.submissionId))) {
      seen.add(String(item.submissionId));
      merged.push(item);
    }
  }
  return merged;
}

function normalizeParam(raw) {
  return Array.isArray(raw) ? raw[0] : raw;
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AssignmentSubmissionsPage() {
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();

  const assignmentId = normalizeParam(params.assignmentId);
  const chatId = normalizeParam(params.chatId);
  const groupType = normalizeParam(params.groupType);
  const title = normalizeParam(params.title);
  const initialSearch = (normalizeParam(params.q) || "").trim();

  const term = getWorkTerm(groupType);
  const isWorkGroup = String(groupType || "").toUpperCase() === "WORK";

  // Data states
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [pageError, setPageError] = useState("");

  // Search & Sort states
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [sortOrder, setSortOrder] = useState("latest");

  // Reject Modal State
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [rejectionNote, setRejectionNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [rejectMode, setRejectMode] = useState(null);
  const [rejectError, setRejectError] = useState("");
  const [isBlockedError, setIsBlockedError] = useState(false);
  const [mediaViewer, setMediaViewer] = useState(null);

  const loadRequestIdRef = useRef(0);
  const abortControllerRef = useRef(null);
  const loadingMoreRef = useRef(false);

  // Sync search bar if navigated here with a new target query
  useEffect(() => {
    if (initialSearch) {
      setSearchTerm(initialSearch);
      setDebouncedSearch(initialSearch);
    }
  }, [initialSearch]);

  // Debounce search query
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 280);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const loadSubmissions = useCallback(
    async (isManualRefresh = false) => {
      if (!assignmentId) return;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const reqId = ++loadRequestIdRef.current;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setPageError("");

      try {
        const storedSession = await getItem("user_session");
        if (controller.signal.aborted || reqId !== loadRequestIdRef.current) {
          return;
        }
        const token = JSON.parse(storedSession || "{}")?.token;
        if (!token) {
          setPageError("User session not found. Please log in again.");
          return;
        }

        const data = await getAssignmentSubmissions(assignmentId, token, {
          q: debouncedSearch || undefined,
          sort: sortOrder,
          limit: SUBMISSIONS_PAGE_SIZE,
          offset: 0,
          signal: controller.signal,
        });
        if (controller.signal.aborted || reqId !== loadRequestIdRef.current) {
          return;
        }
        const incoming = data.submissions || [];
        setSubmissions(incoming);
        setOffset(incoming.length);
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } catch (err) {
        if (
          controller.signal.aborted ||
          err?.name === "AbortError" ||
          reqId !== loadRequestIdRef.current
        ) {
          return;
        }
        setPageError(err.message || "Failed to load submissions.");
      } finally {
        if (reqId === loadRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [assignmentId, debouncedSearch, sortOrder],
  );

  const loadMoreSubmissions = useCallback(async () => {
    if (
      !assignmentId ||
      loading ||
      refreshing ||
      loadingMore ||
      loadingMoreRef.current ||
      !hasMore
    ) {
      return;
    }
    const reqId = loadRequestIdRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const storedSession = await getItem("user_session");
      if (controller.signal.aborted || reqId !== loadRequestIdRef.current) {
        return;
      }
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token) {
        setPageError("User session not found. Please log in again.");
        return;
      }

      const data = await getAssignmentSubmissions(assignmentId, token, {
        q: debouncedSearch || undefined,
        sort: sortOrder,
        limit: SUBMISSIONS_PAGE_SIZE,
        offset,
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== loadRequestIdRef.current) {
        return;
      }
      const incoming = data.submissions || [];
      setSubmissions((prev) => mergeSubmissionsById(prev, incoming));
      setOffset((prev) => prev + incoming.length);
      setHasMore(Boolean(data.hasMore) && incoming.length > 0);
    } catch (err) {
      if (
        controller.signal.aborted ||
        err?.name === "AbortError" ||
        reqId !== loadRequestIdRef.current
      ) {
        return;
      }
      setPageError(err.message || "Failed to load more submissions.");
    } finally {
      if (reqId === loadRequestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [
    assignmentId,
    debouncedSearch,
    sortOrder,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    offset,
  ]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  useEffect(() => {
    return () => {
      loadRequestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, []);

  const openRejectModal = (sub) => {
    setSelectedSubmission(sub);
    setRejectionNote("");
    setRejectError("");
    setIsBlockedError(false);
    setRejectMode(null);
    setRejectModalVisible(true);
  };

  const closeRejectModal = (force = false) => {
    if (rejecting && force !== true) return;
    setRejectModalVisible(false);
    setSelectedSubmission(null);
    setRejectionNote("");
    setRejectError("");
    setIsBlockedError(false);
    setRejectMode(null);
  };

  const handleReject = async (mode) => {
    const trimmed = rejectionNote.trim();
    if (!trimmed) {
      setRejectError("Rejection note is required.");
      return;
    }
    if (!selectedSubmission || !assignmentId) return;

    try {
      setRejecting(true);
      setRejectMode(mode);
      setRejectError("");
      setIsBlockedError(false);

      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token) {
        setRejectError("User session not found. Please log in again.");
        return;
      }

      await rejectAssignmentSubmission(
        assignmentId,
        selectedSubmission.submissionId,
        token,
        {
          mode,
          rejectionNote: trimmed,
        },
      );

      closeRejectModal(true);
      loadSubmissions(false);
    } catch (err) {
      if (err.code === "USER_BLOCKED" || err.message?.includes("USER_BLOCKED")) {
        setIsBlockedError(true);
        setRejectError(
          "Direct messaging is blocked with this member. You can send the rejection note in the group instead.",
        );
      } else {
        setRejectError(err.message || "Failed to reject submission.");
      }
    } finally {
      setRejecting(false);
      setRejectMode(null);
    }
  };

  const renderSubmissionItem = ({ item: sub }) => {
    const isRejected = String(sub.status || "").toUpperCase() === "REJECTED";
    const memberName = sub.studentName || "Unknown Member";

    return (
      <Surface
        elevation={2}
        style={[
          styles.submissionCard,
          {
            backgroundColor: colors.surface,
            borderLeftColor: isRejected ? colors.error : colors.primary,
          },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.memberName, { color: colors.onSurface }]}>
              {memberName}
            </Text>
            {Boolean(
              typeof sub.studentUsername === "string" &&
              sub.studentUsername.trim(),
            ) && (
                <Text
                  style={[styles.username, { color: colors.onSurfaceVariant }]}
                >
                  @{sub.studentUsername.trim()}
                </Text>
              )}
          </View>

          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: isRejected
                  ? colors.errorContainer
                  : "#E8F5E9",
              },
            ]}
          >
            <AppIcon
              name={isRejected ? "close-circle" : "checkmark-circle"}
              size={14}
              color={isRejected ? colors.error : "#2E7D32"}
            />
            <Text
              style={[
                styles.statusBadgeText,
                {
                  color: isRejected ? colors.error : "#2E7D32",
                },
              ]}
            >
              {isRejected ? "REJECTED" : "SUBMITTED"}
            </Text>
          </View>
        </View>

        {/* Metadata tags: ID and Section / Dept */}
        <View style={styles.metaRow}>
          {!!sub.submittedIdentifier && (
            <View
              style={[
                styles.metaTag,
                { backgroundColor: colors.surfaceVariant },
              ]}
            >
              <Text
                style={[styles.metaTagText, { color: colors.onSurfaceVariant }]}
              >
                ID: {sub.submittedIdentifier}
              </Text>
            </View>
          )}

          {!isWorkGroup && !!sub.submittedSection && (
            <View
              style={[
                styles.metaTag,
                { backgroundColor: colors.surfaceVariant },
              ]}
            >
              <Text
                style={[styles.metaTagText, { color: colors.onSurfaceVariant }]}
              >
                Section: {sub.submittedSection}
              </Text>
            </View>
          )}

          {isWorkGroup && !!sub.submittedDepartment && (
            <View
              style={[
                styles.metaTag,
                { backgroundColor: colors.surfaceVariant },
              ]}
            >
              <Text
                style={[styles.metaTagText, { color: colors.onSurfaceVariant }]}
              >
                Dept: {sub.submittedDepartment}
              </Text>
            </View>
          )}

          {!!sub.submittedAt && (
            <Text
              style={[styles.dateText, { color: colors.onSurfaceVariant }]}
            >
              {formatDate(sub.submittedAt)}
            </Text>
          )}
        </View>

        {/* Note if provided */}
        {!!sub.note && (
          <Text
            style={[styles.submissionNote, { color: colors.onSurfaceVariant }]}
          >
            <Text style={{ fontWeight: "700" }}>Note: </Text>
            {sub.note}
          </Text>
        )}

        {/* Rejection Note banner if previously rejected */}
        {isRejected && !!sub.rejectionNote && (
          <View
            style={[
              styles.rejectionBanner,
              {
                backgroundColor: colors.errorContainer,
                borderColor: colors.error,
              },
            ]}
          >
            <AppIcon
              name="information-circle"
              size={16}
              color={colors.onErrorContainer}
            />
            <Text
              style={[
                styles.rejectionBannerText,
                { color: colors.onErrorContainer },
              ]}
            >
              <Text style={{ fontWeight: "700" }}>Reason: </Text>
              {sub.rejectionNote}
            </Text>
          </View>
        )}

        {/* Submitted File Preview */}
        {Boolean(sub.fileUrl || sub.filePath) && (
          <AttachmentPreviewList
            compact
            attachments={[
              {
                fileUrl: sub.fileUrl || sub.filePath,
                fileName: sub.fileName,
                fileType: sub.fileType,
                fileSize: sub.fileSize,
              },
            ]}
            onOpenImage={setMediaViewer}
            onOpenVideo={setMediaViewer}
          />
        )}

        {/* Card Actions */}
        <View style={styles.cardActions}>
          <Button
            mode="contained-tonal"
            compact
            icon="close"
            buttonColor={colors.errorContainer}
            textColor={colors.onErrorContainer}
            onPress={() => openRejectModal(sub)}
          >
            Reject
          </Button>
        </View>
      </Surface>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: `${term.singular} Submissions`,
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
        }}
      />

      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header subtitle & Filter bar (kept outside FlatList to preserve TextInput focus) */}
        <View style={styles.topBar}>
          {!!title && (
            <Text
              style={[styles.assignmentTitle, { color: colors.onSurface }]}
              numberOfLines={1}
            >
              {title}
            </Text>
          )}

          <View style={styles.searchRow}>
            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: colors.surfaceVariant,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <AppIcon
                name="search-outline"
                size={18}
                color={colors.onSurfaceVariant}
              />
              <TextInput
                style={[styles.searchInput, { color: colors.onSurface }]}
                placeholder={`Search by name, username, or ID...`}
                placeholderTextColor={colors.onSurfaceVariant}
                value={searchTerm}
                onChangeText={setSearchTerm}
                autoCapitalize="none"
              />
              {searchTerm.length > 0 && (
                <Pressable onPress={() => setSearchTerm("")}>
                  <AppIcon
                    name="close-circle"
                    size={18}
                    color={colors.onSurfaceVariant}
                  />
                </Pressable>
              )}
            </View>

            <Button
              mode="tonal"
              compact
              icon="sort"
              onPress={() =>
                setSortOrder((prev) => (prev === "latest" ? "oldest" : "latest"))
              }
              style={styles.sortButton}
            >
              {sortOrder === "latest" ? "Latest" : "Oldest"}
            </Button>
          </View>
        </View>

        {/* Global Page Error */}
        {!!pageError && (
          <Surface
            elevation={1}
            style={[
              styles.errorBanner,
              { backgroundColor: colors.errorContainer },
            ]}
          >
            <AppIcon
              name="alert-circle"
              size={18}
              color={colors.onErrorContainer}
            />
            <Text
              style={[
                styles.errorBannerText,
                { color: colors.onErrorContainer },
              ]}
            >
              {pageError}
            </Text>
          </Surface>
        )}

        {/* Submissions List */}
        {loading && !refreshing ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={submissions}
            keyExtractor={(item, idx) => String(item.submissionId ?? idx)}
            renderItem={renderSubmissionItem}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadSubmissions(true)}
                tintColor={colors.primary}
              />
            }
            onEndReached={loadMoreSubmissions}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <AppIcon
                  name="file-tray-outline"
                  size={52}
                  color={colors.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colors.onBackground }]}
                >
                  No Submissions Found
                </Text>
                <Text
                  style={[styles.emptySub, { color: colors.onSurfaceVariant }]}
                >
                  {debouncedSearch
                    ? "No submissions matched your search criteria."
                    : "No members have submitted yet."}
                </Text>
              </View>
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
      </View>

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

      {/* REJECT SUBMISSION MODAL */}
      <Modal
        visible={rejectModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => closeRejectModal()}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeRejectModal()}
          />
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.elevation?.level3 || colors.surface,
                borderColor: colors.outlineVariant,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              Reject Submission
            </Text>

            <Text
              style={[styles.modalSubtitle, { color: colors.onSurfaceVariant }]}
            >
              Provide a reason for rejecting the submission from{" "}
              <Text style={{ fontWeight: "700", color: colors.onSurface }}>
                {selectedSubmission?.studentName || "member"}
              </Text>
              .
            </Text>

            <TextInput
              style={[
                styles.rejectionInput,
                {
                  color: colors.onSurface,
                  borderColor:
                    rejectError && !rejectionNote.trim()
                      ? colors.error
                      : colors.outline,
                },
              ]}
              placeholder="Reason for rejection (required)..."
              placeholderTextColor={colors.onSurfaceVariant}
              multiline
              numberOfLines={4}
              value={rejectionNote}
              onChangeText={(text) => {
                setRejectionNote(text);
                if (rejectError) setRejectError("");
                setIsBlockedError(false);
              }}
            />

            {!!rejectError && (
              <View
                accessibilityRole="alert"
                style={[
                  styles.modalErrorBox,
                  { backgroundColor: colors.errorContainer },
                ]}
              >
                <AppIcon
                  name="alert-circle"
                  size={16}
                  color={colors.onErrorContainer}
                />
                <Text
                  style={[
                    styles.modalErrorText,
                    { color: colors.onErrorContainer },
                  ]}
                >
                  {rejectError}
                </Text>
              </View>
            )}

            <View style={styles.modalActionRow}>
              <Button
                mode="text"
                disabled={rejecting}
                onPress={() => closeRejectModal()}
                style={styles.modalBtn}
              >
                Cancel
              </Button>

              <Button
                mode="outlined"
                disabled={rejecting}
                loading={rejecting && rejectMode === "PRIVATE"}
                onPress={() => handleReject("PRIVATE")}
                style={styles.modalBtn}
              >
                Send Privately
              </Button>

              <Button
                mode="contained"
                disabled={rejecting}
                loading={rejecting && rejectMode === "GROUP"}
                onPress={() => handleReject("GROUP")}
                style={styles.modalBtn}
              >
                Send in Group
              </Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 8,
  },
  assignmentTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    height: 42,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    height: "100%",
    padding: 0,
  },
  sortButton: {
    borderRadius: 8,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  footerLoader: {
    paddingVertical: 12,
    alignItems: "center",
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  emptySub: {
    fontSize: 14,
    textAlign: "center",
  },
  submissionCard: {
    borderRadius: 12,
    borderLeftWidth: 4,
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  memberName: {
    fontSize: 16,
    fontWeight: "700",
  },
  username: {
    fontSize: 13,
    marginTop: 1,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  metaTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  metaTagText: {
    fontSize: 12,
    fontWeight: "600",
  },
  dateText: {
    fontSize: 12,
    marginLeft: "auto",
  },
  submissionNote: {
    fontSize: 14,
    lineHeight: 20,
  },
  rejectionBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  rejectionBannerText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  cardActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    padding: 10,
    borderRadius: 8,
  },
  errorBannerText: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  modalContent: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  modalSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  rejectionInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 90,
    textAlignVertical: "top",
    fontSize: 14,
  },
  modalErrorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 10,
    borderRadius: 8,
  },
  modalErrorText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  modalActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  modalBtn: {
    minWidth: 80,
  },
});