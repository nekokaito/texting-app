import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

export default function AttachmentMenu({
  styles,
  onTakePhotoPress,
  onRecordVideoPress,
  onMediaPress,
  onDocumentPress,
}) {
  return (
    <View style={styles.attachmentMenu}>
      <Pressable style={styles.attachmentOption} onPress={onTakePhotoPress}>
        <View style={styles.cameraIconContainer}>
          <Ionicons name="camera-outline" size={23} color="#FFFFFF" />
        </View>
        <Text style={styles.attachmentOptionText}>Take Photo</Text>
      </Pressable>

      <Pressable style={styles.attachmentOption} onPress={onRecordVideoPress}>
        <View style={styles.videoCaptureIconContainer}>
          <Ionicons name="videocam-outline" size={23} color="#FFFFFF" />
        </View>
        <Text style={styles.attachmentOptionText}>Record Video</Text>
      </Pressable>

      <Pressable style={styles.attachmentOption} onPress={onMediaPress}>
        <View style={styles.mediaIconContainer}>
          <Ionicons name="images-outline" size={23} color="#FFFFFF" />
        </View>
        <Text style={styles.attachmentOptionText}>Media</Text>
      </Pressable>

      <Pressable style={styles.attachmentOption} onPress={onDocumentPress}>
        <View style={styles.documentIconContainer}>
          <Ionicons name="document-outline" size={23} color="#FFFFFF" />
        </View>
        <Text style={styles.attachmentOptionText}>Document</Text>
      </Pressable>
    </View>
  );
}