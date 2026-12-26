import GroupRolePicker from "../../../../components/chat-info/GroupRolePicker";
import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import AppIcon from "../../../../components/AppIcon";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useState } from "react";
import {
  Alert,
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
import { openDocumentInApp } from "../../../../utils/mediaUtils";
import { getItem } from "../../../../utils/storage";

// assignments screen
export default function AssignmentsPage() {
  const mediaBusy = useMediaUploadBusy();
  const { id, itemId } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const { colors } = theme;

  const [assignments, setAssignments] = useState([]);
  const visibleAssignments = itemId
    ? assignments.filter((item) => String(item.assignmentId) === itemId)
    : assignments;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  // Create Assignment Modal
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [roleToken, setRoleToken] = useState(null);
  const [roleId, setRoleId] = useState(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [questionAttachments, setQuestionAttachments] = useState([]);
  const [creating, setCreating] = useState(false);

  // Submit Assignment Modal
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submitModalVisible, setSubmitModalVisible] = useState(false);
  const [submissionFile, setSubmissionFile] = useState(null);
  const [submissionNote, setSubmissionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Admin Submissions Modal
  const [submissionsModalVisible, setSubmissionsModalVisible] = useState(false);
  const [submissions, setSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  // loads assignments and the member’s group role
  const loadAssignmentsAndRole = useCallback(async () => {
    if (!id) return;
    try {
      const storedSession = await getItem("user_session");
      const session = JSON.parse(storedSession || "{}");
      const token = session.token;
      setRoleToken(token);
      const currentUserId = session.userId || session.user?.userId;
      if (!token) return;

      const [assignmentsRes, membersRes] = await Promise.all([
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${id}/assignments`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${id}/members`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (assignmentsRes.ok) {
        const data = await assignmentsRes.json();
        setAssignments(data.assignments || []);
      }

      if (membersRes.ok) {
        const mData = await membersRes.json();
        const me = (mData.members || []).find(
          (m) => String(m.userId) === String(currentUserId),
        );
        setIsAdmin(me?.role === "ADMIN" || me?.role === "OWNER");
      }
    } catch (err) {
      console.error("Load assignments error:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadAssignmentsAndRole();
    }, [loadAssignmentsAndRole]),
  );

  // picks question document
  const handlePickQuestionDocument = async () => {
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) {
        setQuestionAttachments((prev) => [...prev, picked]);
      }
    } catch (err) {
      Alert.alert("File Error", err.message || "Could not pick file.");
    }
  };

  // picks question media
  const handlePickQuestionMedia = async () => {
    try {
      const picked = await pickMediaFromGallery();
      if (picked) {
        setQuestionAttachments((prev) => [...prev, picked]);
      }
    } catch (err) {
      Alert.alert("Media Error", err.message || "Could not pick media.");
    }
  };

  const removeQuestionAttachmentAt = (idx) => {
    setQuestionAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  // picks submission file
  const handlePickSubmissionFile = async () => {
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) {
        setSubmissionFile(picked);
      }
    } catch (err) {
      Alert.alert("File Error", err.message || "Could not pick file.");
    }
  };

  // picks submission media
  const handlePickSubmissionMedia = async () => {
    try {
      const picked = await pickMediaFromGallery();
      if (picked) {
        setSubmissionFile(picked);
      }
    } catch (err) {
      Alert.alert("Media Error", err.message || "Could not pick media.");
    }
  };

  // uploads question files before publishing the assignment
  const handleCreateAssignment = async () => {
    if (!title.trim()) {
      Alert.alert("Validation", "Assignment title is required.");
      return;
    }

    try {
      setCreating(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;

      const uploadedAttachments = [];
      for (const item of questionAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${id}/assignments`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: title.trim(),
          roleId,
          description: description.trim(),
          dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          attachments: uploadedAttachments,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to create assignment.");
      }

      setCreateModalVisible(false);
      setTitle("");
      setRoleId(null);
      setDescription("");
      setQuestionAttachments([]);
      loadAssignmentsAndRole();
    } catch (err) {
      Alert.alert("Error", err.message || "Could not create assignment.");
    } finally {
      setCreating(false);
    }
  };

  // uploads the selected files before submitting the assignment
  const handleSubmitAssignment = async () => {
    if (!submissionFile || !selectedAssignment) {
      Alert.alert("Validation", "Please choose a file to submit.");
      return;
    }

    try {
      setSubmitting(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;

      const uploaded = await uploadAttachmentToCloudinary(
        submissionFile,
        token,
      );

      const res = await fetch(
        `${API_URL}/api/assignments/${selectedAssignment.assignmentId}/submit`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fileUrl: uploaded.fileUrl,
            fileName: uploaded.fileName,
            fileType: uploaded.fileType,
            fileSize: uploaded.fileSize,
            note: submissionNote.trim(),
          }),
        },
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Submission failed.");
      }

      setSubmitModalVisible(false);
      setSubmissionFile(null);
      setSubmissionNote("");
      loadAssignmentsAndRole();
    } catch (err) {
      Alert.alert("Error", err.message || "Could not submit assignment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewSubmissions = async (assignmentId) => {
    try {
      setLoadingSubmissions(true);
      setSubmissionsModalVisible(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;

      const res = await fetchWithDatabaseRetry(
        `${API_URL}/api/assignments/${assignmentId}/submissions`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (res.ok) {
        const data = await res.json();
        setSubmissions(data.submissions || []);
      } else {
        Alert.alert("Error", "Failed to load submissions.");
      }
    } catch {
      Alert.alert("Error", "Could not fetch submissions.");
    } finally {
      setLoadingSubmissions(false);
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

  return (
    <>
      <Stack.Screen
        options={{
          title: "Assignments",
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
          headerRight: () =>
            isAdmin ? (
              <Button
                compact
                mode="text"
                onPress={() => setCreateModalVisible(true)}
              >
                + Create
              </Button>
            ) : null,
        }}
      />

      {loading ? (
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          style={[styles.container, { backgroundColor: colors.background }]}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadAssignmentsAndRole();
              }}
              tintColor={colors.primary}
            />
          }
        >
          {itemId && (
            <Button onPress={() => router.setParams({ itemId: "" })}>
              View all assignments
            </Button>
          )}
          {itemId && visibleAssignments.length === 0 ? (
            <Text style={{ color: colors.onSurface }}>
              This assignment is unavailable.
            </Text>
          ) : visibleAssignments.length === 0 ? (
            <View style={styles.emptyBox}>
              <AppIcon
                name="document-text-outline"
                size={48}
                color={colors.onSurfaceVariant}
              />
              <Text style={[styles.emptyTitle, { color: colors.onBackground }]}>
                No Assignments Yet
              </Text>
              <Text
                style={[styles.emptyBody, { color: colors.onSurfaceVariant }]}
              >
                Coursework and tasks assigned to this group will appear here for
                submission.
              </Text>
              {isAdmin && (
                <Button
                  mode="contained"
                  style={{ marginTop: 18 }}
                  onPress={() => setCreateModalVisible(true)}
                >
                  Create Assignment
                </Button>
              )}
            </View>
          ) : (
            visibleAssignments.map((item, idx) => (
              <Surface
                key={item.assignmentId || idx}
                elevation={2}
                style={[
                  styles.assignmentCard,
                  {
                    backgroundColor: colors.surface,
                    borderLeftColor: colors.tertiary,
                  },
                ]}
              >
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: colors.tertiaryContainer },
                    ]}
                  >
                    <AppIcon
                      name="document-text"
                      size={13}
                      color={colors.onTertiaryContainer}
                    />
                    <Text
                      style={[
                        styles.badgeText,
                        { color: colors.onTertiaryContainer },
                      ]}
                    >
                      ASSIGNMENT
                    </Text>
                  </View>

                  {!!item.dueDate && (
                    <Text
                      style={[
                        styles.dueText,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Due {formatDate(item.dueDate)}
                    </Text>
                  )}
                </View>

                <Text style={[styles.cardTitle, { color: colors.onSurface }]}>
                  {item.title}
                </Text>

                {!!item.description && (
                  <Text
                    style={[
                      styles.cardBody,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {item.description}
                  </Text>
                )}

                {/* Question PDFs / Attached Files */}
                {item.attachments &&
                  item.attachments.map((att, attIdx) => (
                    <Pressable
                      key={att.attachmentId || attIdx}
                      style={[
                        styles.attachmentChip,
                        { backgroundColor: colors.secondaryContainer },
                      ]}
                      onPress={() =>
                        openDocumentInApp(
                          att.filePath || att.fileUrl,
                          att.fileName,
                        )
                      }
                    >
                      <AppIcon
                        name="document-attach-outline"
                        size={17}
                        color={colors.onSecondaryContainer}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.attachmentText,
                          { color: colors.onSecondaryContainer },
                        ]}
                      >
                        {att.fileName || "Question Attachment"}
                      </Text>
                    </Pressable>
                  ))}

                <View style={styles.actionFooter}>
                  {isAdmin ? (
                    <Button
                      mode="contained-tonal"
                      icon="folder-open-outline"
                      onPress={() => handleViewSubmissions(item.assignmentId)}
                    >
                      View Submissions
                    </Button>
                  ) : item.userSubmission ? (
                    <View style={styles.submittedRow}>
                      <Pressable
                        style={styles.submittedBadge}
                        onPress={() =>
                          openDocumentInApp(
                            item.userSubmission.fileUrl ||
                              item.userSubmission.filePath,
                            item.userSubmission.fileName,
                          )
                        }
                      >
                        <AppIcon
                          name="checkmark-circle"
                          size={18}
                          color="#34C759"
                        />
                        <Text style={styles.submittedText} numberOfLines={1}>
                          {item.userSubmission.fileName}
                        </Text>
                      </Pressable>

                      <Button
                        mode="outlined"
                        compact
                        onPress={() => {
                          setSelectedAssignment(item);
                          setSubmitModalVisible(true);
                        }}
                      >
                        Resubmit
                      </Button>
                    </View>
                  ) : (
                    <Button
                      mode="contained"
                      icon="upload-outline"
                      disabled={item.isLocked}
                      onPress={() => {
                        setSelectedAssignment(item);
                        setSubmitModalVisible(true);
                      }}
                    >
                      {item.isLocked
                        ? "Submissions Locked"
                        : "Submit Assignment"}
                    </Button>
                  )}
                </View>
              </Surface>
            ))
          )}
        </ScrollView>
      )}

      {/* CREATE ASSIGNMENT MODAL */}
      <Modal
        visible={createModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !creating && setCreateModalVisible(false)}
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
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                Create Assignment
              </Text>
              <GroupRolePicker
                chatId={id}
                token={roleToken}
                enabled={createModalVisible}
                value={roleId}
                onChange={setRoleId}
              />
              <TextInput
                placeholder="Assignment Title"
                placeholderTextColor={colors.onSurfaceVariant}
                value={title}
                onChangeText={setTitle}
                style={[
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
              <TextInput
                placeholder="Instructions..."
                placeholderTextColor={colors.onSurfaceVariant}
                value={description}
                onChangeText={setDescription}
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
                  disabled={mediaBusy || creating}
                  onPress={handlePickQuestionDocument}
                >
                  Attach PDF / File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || creating}
                  onPress={handlePickQuestionMedia}
                >
                  Photo / Video
                </Button>
              </View>

              {questionAttachments.length > 0 && (
                <View style={styles.selectedFilesBox}>
                  {questionAttachments.map((file, idx) => (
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
                      <Pressable
                        onPress={() => removeQuestionAttachmentAt(idx)}
                      >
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
                  disabled={creating}
                  onPress={() => setCreateModalVisible(false)}
                >
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={creating}
                  disabled={creating}
                  onPress={handleCreateAssignment}
                >
                  Post
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* SUBMIT ASSIGNMENT MODAL */}
      <Modal
        visible={submitModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !submitting && setSubmitModalVisible(false)}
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
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                Submit Assignment
              </Text>
              <Text
                style={{
                  marginBottom: 12,
                  color: colors.onSurfaceVariant,
                  fontWeight: "600",
                }}
              >
                {selectedAssignment?.title}
              </Text>

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="upload"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={handlePickSubmissionFile}
                >
                  Select File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={handlePickSubmissionMedia}
                >
                  Photo / Video
                </Button>
              </View>

              {submissionFile && (
                <View
                  style={[
                    styles.selectedFileChip,
                    {
                      backgroundColor: colors.secondaryContainer,
                      marginTop: 10,
                    },
                  ]}
                >
                  <AppIcon
                    name="document-attach-outline"
                    size={16}
                    color={colors.onSecondaryContainer}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.selectedFileText,
                      { color: colors.onSecondaryContainer },
                    ]}
                  >
                    {submissionFile.name}
                  </Text>
                  <Pressable onPress={() => setSubmissionFile(null)}>
                    <AppIcon
                      name="close-circle"
                      size={17}
                      color={colors.onSecondaryContainer}
                    />
                  </Pressable>
                </View>
              )}

              <TextInput
                placeholder="Notes for instructor (optional)"
                placeholderTextColor={colors.onSurfaceVariant}
                value={submissionNote}
                onChangeText={setSubmissionNote}
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor: colors.outline,
                    marginTop: 12,
                  },
                ]}
              />

              <View style={styles.modalButtons}>
                <Button
                  disabled={submitting}
                  onPress={() => setSubmitModalVisible(false)}
                >
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={submitting}
                  disabled={submitting}
                  onPress={handleSubmitAssignment}
                >
                  Submit
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ADMIN SUBMISSIONS MODAL */}
      <Modal
        visible={submissionsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSubmissionsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              { backgroundColor: colors.surface, maxHeight: "80%" },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              Student Submissions
            </Text>

            {loadingSubmissions ? (
              <ActivityIndicator
                style={{ marginVertical: 20 }}
                color={colors.primary}
              />
            ) : submissions.length === 0 ? (
              <Text
                style={{ marginVertical: 15, color: colors.onSurfaceVariant }}
              >
                No submissions received yet.
              </Text>
            ) : (
              <ScrollView style={{ marginVertical: 8 }}>
                {submissions.map((sub, idx) => (
                  <View
                    key={sub.submissionId || idx}
                    style={{ marginBottom: 14 }}
                  >
                    <Text
                      style={{ fontWeight: "700", color: colors.onSurface }}
                    >
                      {sub.studentName || "Student"}
                    </Text>
                    {!!sub.note && (
                      <Text
                        style={{
                          fontSize: 13,
                          color: colors.onSurfaceVariant,
                          marginTop: 2,
                        }}
                      >
                        Note: {sub.note}
                      </Text>
                    )}
                    <Pressable
                      style={[
                        styles.attachmentChip,
                        { backgroundColor: colors.secondaryContainer },
                      ]}
                      onPress={() =>
                        openDocumentInApp(
                          sub.fileUrl || sub.filePath,
                          sub.fileName,
                        )
                      }
                    >
                      <AppIcon
                        name="download-outline"
                        size={17}
                        color={colors.onSecondaryContainer}
                      />
                      <Text
                        style={[
                          styles.attachmentText,
                          { color: colors.onSecondaryContainer },
                        ]}
                      >
                        {sub.fileName || "Open Submission"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

            <View style={styles.modalButtons}>
              <Button onPress={() => setSubmissionsModalVisible(false)}>
                Close
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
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
  assignmentCard: {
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
  dueText: { fontSize: 12, fontWeight: "600" },
  cardTitle: { fontSize: 19, fontWeight: "700", lineHeight: 25 },
  cardBody: { fontSize: 15, lineHeight: 22, marginTop: 8 },
  actionFooter: { marginTop: 14 },
  submittedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  submittedBadge: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  submittedText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#34C759",
  },
  attachmentChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 10,
  },
  attachmentText: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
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
