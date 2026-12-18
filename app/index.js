import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { clearStoredSession, isJwtTokenExpired } from "../utils/authSession";
import { getItem } from "../utils/storage";

const SESSION_KEY = "user_session";

export default function Index() {
  const [loading, setLoading] = useState(true);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    checkSession();
  }, []);

  // checks the saved session before choosing the first screen
  const checkSession = async () => {
    try {
      const raw = await getItem(SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const token = parsed?.token;

      if (token && !isJwtTokenExpired(token)) {
        setHasSession(true);
      } else {
        if (raw) {
          await clearStoredSession();
        }
        setHasSession(false);
      }
    } catch {
      setHasSession(false);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (hasSession) {
    return <Redirect href="/chats" />;
  }

  return <Redirect href="/welcome" />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
