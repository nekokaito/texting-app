import AppIcon from "../AppIcon";
import { Pressable, Text, View } from "react-native";
import { onBrandYellow } from "../../constants/YellowTheme";

// attachment menu component
export default function AttachmentMenu({
  styles,
  onMediaPress,
  onDocumentPress,
  onCustomSendPress,
}) {
  return (
    <View style={styles.attachmentMenu}>
      <Pressable style={styles.attachmentOption} onPress={onMediaPress}>
        <View style={styles.mediaIconContainer}>
          <AppIcon name="images-outline" size={23} color={onBrandYellow} />
        </View>
        <Text style={styles.attachmentOptionText}>Media</Text>
      </Pressable>

      <Pressable style={styles.attachmentOption} onPress={onDocumentPress}>
        <View style={styles.documentIconContainer}>
          <AppIcon name="document-outline" size={23} color="#FFFFFF" />
        </View>
        <Text style={styles.attachmentOptionText}>Document</Text>
      </Pressable>
      {onCustomSendPress && (
        <Pressable style={styles.attachmentOption} onPress={onCustomSendPress}>
          <View style={styles.documentIconContainer}>
            <AppIcon name="people-outline" size={23} color="#FFFFFF" />
          </View>
          <Text style={styles.attachmentOptionText}>Custom send</Text>
        </Pressable>
      )}
    </View>
  );
}
