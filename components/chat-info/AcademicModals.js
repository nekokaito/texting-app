import GroupRolePicker from "./GroupRolePicker";
import AppIcon from "../AppIcon";
import { useState } from "react";
import {
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ActivityIndicator, Button, useTheme } from "react-native-paper";

import { API_URL } from "../../constants/API";
import {
  pickDocumentFromDevice,
  pickMediaFromGallery,
} from "../../services/attachmentService";
import {
  uploadAttachmentToCloudinary,
  useMediaUploadBusy,
} from "../../services/mediaService";
import { openDocumentInApp } from "../../utils/mediaUtils";
import { getItem } from "../../utils/storage";

// shows group forms for notices, assignments, and submissions
export default function AcademicModals({
  chatId,
  roleToken,
  noticeModalVisible,
  onCloseNoticeModal,
  onNoticeCreated,
  assignmentModalVisible,
  onCloseAssignmentModal,
  onAssignmentCreated,
  submissionModalVisible,
  selectedAssignment,
  onCloseSubmissionModal,
  onAssignmentSubmitted,
  adminSubmissionsModalVisible,
  loadingSubmissions,
  currentSubmissions,
  onCloseAdminSubmissionsModal,
}) {
  const { colors } = useTheme();
  const { width: windowWidth, height: windowHeight } = Dimensions.get("window");

  // Create Notice State
  const [noticeRoleId, setNoticeRoleId] = useState(null);
  const [assignmentRoleId, setAssignmentRoleId] = useState(null);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeContent, setNoticeContent] = useState("");
  const mediaBusy = useMediaUploadBusy();
  const [noticeAttachments, setNoticeAttachments] = useState([]);
  const [postingNotice, setPostingNotice] = useState(false);

  // Create Assignment State
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [assignmentDesc, setAssignmentDesc] = useState("");
  const [assignmentAttachments, setAssignmentAttachments] = useState([]);
  const [postingAssignment, setPostingAssignment] = useState(false);

  // Submit Assignment State
  const [submissionFile, setSubmissionFile] = useState(null);
  const [submissionNote, setSubmissionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const pickFileToList = async (setter) => {
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) setter((prev) => [...prev, picked]);
    } catch (err) {
      Alert.alert("File Error", err.message || "Could not select file.");
    }
  };

  const pickMediaToList = async (setter) => {
    try {
      const picked = await pickMediaFromGallery();
      if (picked) setter((prev) => [...prev, picked]);
    } catch (err) {
      Alert.alert("Media Error", err.message || "Could not select media.");
    }
  };

  const handleOpenFile = async (fileUrl, fileName) => {
    if (!fileUrl) {
      Alert.alert("Error", "File URL is not available.");
      return;
    }
    await openDocumentInApp(fileUrl, fileName);
  };

  // creates notice
  async function handleCreateNotice() {
    if (!noticeTitle.trim() || !noticeContent.trim()) {
      Alert.alert("Error", "Title and content are required.");
      return;
    }

    try {
      setPostingNotice(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const uploadedAttachments = [];
      for (const item of noticeAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${chatId}/notices`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: noticeTitle.trim(),
          roleId: noticeRoleId,
          content: noticeContent.trim(),
          attachments: uploadedAttachments,
        }),
      });

      if (res.ok) {
        onCloseNoticeModal();
        setNoticeTitle("");
        setNoticeRoleId(null);
        setNoticeContent("");
        setNoticeAttachments([]);
        onNoticeCreated?.(token);
      } else {
        const errData = await res.json();
        Alert.alert("Error", errData.error || "Failed to create notice.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "An unexpected error occurred.");
    } finally {
      setPostingNotice(false);
    }
  }

  // creates assignment
  async function handleCreateAssignment() {
    if (!assignmentTitle.trim()) {
      Alert.alert("Error", "Assignment title is required.");
      return;
    }

    try {
      setPostingAssignment(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

      const uploadedAttachments = [];
      for (const item of assignmentAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${chatId}/assignments`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: assignmentTitle.trim(),
          roleId: assignmentRoleId,
          description: assignmentDesc.trim(),
          dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          attachments: uploadedAttachments,
        }),
      });

      if (res.ok) {
        onCloseAssignmentModal();
        setAssignmentTitle("");
        setAssignmentRoleId(null);
        setAssignmentDesc("");
        setAssignmentAttachments([]);
        onAssignmentCreated?.(token);
      } else {
        const errData = await res.json();
        Alert.alert("Error", errData.error || "Failed to create assignment.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "An unexpected error occurred.");
    } finally {
      setPostingAssignment(false);
    }
  }

  async function handleSubmitAssignment() {
    if (!submissionFile) {
      Alert.alert("Error", "Please select a file to submit.");
      return;
    }

    try {
      setSubmitting(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession)?.token;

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

      if (res.ok) {
        onCloseSubmissionModal();
        setSubmissionFile(null);
        setSubmissionNote("");
        onAssignmentSubmitted?.(token);
      } else {
        const errData = await res.json();
        Alert.alert("Error", errData.error || "Failed to submit assignment.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "An unexpected error occurred.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {/* CREATE NOTICE OVERLAY */}
      {noticeModalVisible && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !postingNotice && onCloseNoticeModal()}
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
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                New Notice & Announcement
              </Text>
              <GroupRolePicker
                chatId={chatId}
                token={roleToken}
                enabled={noticeModalVisible}
                value={noticeRoleId}
                onChange={setNoticeRoleId}
              />
              <TextInput
                placeholder="Announcement Title"
                placeholderTextColor={colors.onSurfaceVariant}
                value={noticeTitle}
                onChangeText={setNoticeTitle}
                style={[
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
              <TextInput
                placeholder="Write your announcement details..."
                placeholderTextColor={colors.onSurfaceVariant}
                value={noticeContent}
                onChangeText={setNoticeContent}
                multiline
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor: colors.outline,
                    height: 96,
                    textAlignVertical: "top",
                  },
                ]}
              />

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="file-document-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || postingNotice}
                  onPress={() => pickFileToList(setNoticeAttachments)}
                >
                  Attach File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || postingNotice}
                  onPress={() => pickMediaToList(setNoticeAttachments)}
                >
                  Photo / Video
                </Button>
              </View>

              {noticeAttachments.length > 0 && (
                <View style={styles.selectedFilesBox}>
                  {noticeAttachments.map((file, idx) => (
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
                        onPress={() =>
                          setNoticeAttachments((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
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
                <Button disabled={postingNotice} onPress={onCloseNoticeModal}>
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={postingNotice}
                  disabled={postingNotice}
                  onPress={handleCreateNotice}
                >
                  Publish
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* CREATE ASSIGNMENT OVERLAY */}
      {assignmentModalVisible && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !postingAssignment && onCloseAssignmentModal()}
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
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                New Assignment
              </Text>
              <GroupRolePicker
                chatId={chatId}
                token={roleToken}
                enabled={assignmentModalVisible}
                value={assignmentRoleId}
                onChange={setAssignmentRoleId}
              />
              <TextInput
                placeholder="Assignment Title"
                placeholderTextColor={colors.onSurfaceVariant}
                value={assignmentTitle}
                onChangeText={setAssignmentTitle}
                style={[
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
              <TextInput
                placeholder="Instructions..."
                placeholderTextColor={colors.onSurfaceVariant}
                value={assignmentDesc}
                onChangeText={setAssignmentDesc}
                multiline
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor: colors.outline,
                    height: 96,
                    textAlignVertical: "top",
                  },
                ]}
              />

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="file-document-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || postingAssignment}
                  onPress={() => pickFileToList(setAssignmentAttachments)}
                >
                  Attach PDF / File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || postingAssignment}
                  onPress={() => pickMediaToList(setAssignmentAttachments)}
                >
                  Photo / Video
                </Button>
              </View>

              {assignmentAttachments.length > 0 && (
                <View style={styles.selectedFilesBox}>
                  {assignmentAttachments.map((file, idx) => (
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
                        onPress={() =>
                          setAssignmentAttachments((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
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
                  disabled={postingAssignment}
                  onPress={onCloseAssignmentModal}
                >
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={postingAssignment}
                  disabled={postingAssignment}
                  onPress={handleCreateAssignment}
                >
                  Post
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* SUBMIT ASSIGNMENT OVERLAY */}
      {submissionModalVisible && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !submitting && onCloseSubmissionModal()}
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
                  onPress={async () => {
                    const picked = await pickDocumentFromDevice();
                    if (picked) setSubmissionFile(picked);
                  }}
                >
                  Select File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={async () => {
                    const picked = await pickMediaFromGallery();
                    if (picked) setSubmissionFile(picked);
                  }}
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
                <Button disabled={submitting} onPress={onCloseSubmissionModal}>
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
      )}

      {/* ADMIN SUBMISSIONS OVERLAY */}
      {adminSubmissionsModalVisible && (
        <View
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onCloseAdminSubmissionsModal}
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
              Student Submissions
            </Text>

            {loadingSubmissions ? (
              <ActivityIndicator
                style={{ marginVertical: 20 }}
                color={colors.primary}
              />
            ) : currentSubmissions.length === 0 ? (
              <Text
                style={{ marginVertical: 15, color: colors.onSurfaceVariant }}
              >
                No submissions received yet.
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 320, marginVertical: 10 }}>
                {currentSubmissions.map((sub, idx) => (
                  <View
                    key={sub.submissionId || idx}
                    style={{ marginBottom: 12 }}
                  >
                    {idx > 0 && (
                      <View
                        style={[
                          styles.separator,
                          {
                            backgroundColor: colors.outlineVariant,
                            marginBottom: 8,
                          },
                        ]}
                      />
                    )}
                    <Text
                      style={{ fontWeight: "bold", color: colors.onSurface }}
                    >
                      {sub.studentName || sub.userName || "Student"}
                    </Text>
                    {!!sub.note && (
                      <Text
                        style={{
                          fontSize: 13,
                          color: colors.onSurfaceVariant,
                          marginVertical: 2,
                        }}
                      >
                        Note: {sub.note}
                      </Text>
                    )}
                    <Pressable
                      style={[styles.attachmentChip, { marginTop: 6 }]}
                      onPress={() =>
                        handleOpenFile(
                          sub.fileUrl || sub.filePath,
                          sub.fileName,
                        )
                      }
                    >
                      <AppIcon
                        name="download-outline"
                        size={18}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          styles.attachmentChipText,
                          { color: colors.primary },
                        ]}
                      >
                        {sub.fileName || "Download Submission"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

            <View style={styles.modalButtons}>
              <Button onPress={onCloseAdminSubmissionsModal}>Close</Button>
            </View>
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    zIndex: 1000,
  },
  modalContent: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    maxHeight: "82%",
    overflow: "hidden",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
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
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  attachmentChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 10,
  },
  attachmentChipText: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
});
