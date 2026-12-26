import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import AppIcon from "./AppIcon";
import {
  dismissDatabaseIssue,
  retryDatabaseReads,
  subscribeToDatabaseIssues,
} from "../utils/databaseRetry";

// database issue dialog component
export default function DatabaseIssueDialog() {
  const { colors } = useTheme();
  const [{ visible, retrying }, setState] = useState({
    visible: false,
    retrying: false,
  });

  useEffect(() => subscribeToDatabaseIssues(setState), []);

  return (
    <Portal>
      <Dialog
        visible={visible}
        onDismiss={dismissDatabaseIssue}
        dismissable={!retrying}
        dismissableBackButton={!retrying}
        style={[styles.dialog, { backgroundColor: colors.surface }]}
      >
        <Dialog.Content style={styles.content}>
          <View
            style={[styles.icon, { backgroundColor: colors.errorContainer }]}
          >
            <AppIcon
              name="database-outline"
              size={32}
              color={colors.onErrorContainer}
            />
          </View>
          <Text
            accessibilityRole="header"
            variant="headlineSmall"
            style={styles.center}
          >
            Database issue
          </Text>
          <Text
            variant="bodyMedium"
            style={[styles.center, { color: colors.onSurfaceVariant }]}
          >
            We couldn’t load your data. Try again in a moment.
          </Text>
          <Button
            mode="contained"
            icon="refresh"
            onPress={retryDatabaseReads}
            loading={retrying}
            disabled={retrying}
            style={styles.retry}
            contentStyle={styles.buttonContent}
          >
            {retrying ? "Retrying…" : "Retry"}
          </Button>
          <Button onPress={dismissDatabaseIssue} disabled={retrying}>
            Dismiss
          </Button>
        </Dialog.Content>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  dialog: { alignSelf: "center", width: "88%", maxWidth: 400 },
  content: { alignItems: "center", gap: 12 },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  center: { textAlign: "center" },
  retry: { alignSelf: "stretch", marginTop: 8 },
  buttonContent: { minHeight: 48 },
});
