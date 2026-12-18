import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { Button } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_URL, setApiUrl } from "../constants/API";
import { darkYellowColors, lightYellowColors } from "../constants/YellowTheme";
import { clearChatCache } from "../services/chatCacheService";
import { apiUrlFromAddress, checkApiServer } from "../utils/developmentServer";
import { getItem, removeItem, saveItem } from "../utils/storage";

const ADDRESS_KEY = "development_api_url";
const enabled =
  __DEV__ || process.env.EXPO_PUBLIC_DEVELOPMENT_SERVER === "true";
const disconnected =
  "The server is not connected. The address may be incorrect.";

export default function DevelopmentServerGate({ children }) {
  const [ready, setReady] = useState(!enabled);
  const [checking, setChecking] = useState(enabled);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const colors =
    useColorScheme() === "dark" ? darkYellowColors : lightYellowColors;

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    // restore and check the endpoint before mounting screens that use it
    async function checkStartupAddress() {
      let savedUrl;
      try {
        savedUrl = await getItem(ADDRESS_KEY);
      } catch {
        if (active) {
          setError("The saved server address could not be read.");
          setChecking(false);
        }
        return;
      }

      const url = savedUrl || API_URL;
      const reachable = await checkApiServer(url);
      if (!active) return;

      setApiUrl(url);
      setAddress(url.replace(/^https?:\/\//i, ""));
      setChecking(false);
      if (reachable) setReady(true);
      else setError(disconnected);
    }

    checkStartupAddress();
    return () => {
      active = false;
    };
  }, []);

  async function connect() {
    if (checking) return;
    let url;
    try {
      const parsed = apiUrlFromAddress(address);
      url =
        address.trim() === API_URL.replace(/^https?:\/\//i, "")
          ? API_URL
          : parsed;
    } catch (validationError) {
      setError(validationError.message);
      return;
    }

    setChecking(true);
    setError("");
    try {
      if (!(await checkApiServer(url))) {
        setError(disconnected);
        return;
      }

      if (url !== API_URL) {
        // avoid sending a previous server's login token to a different server
        await removeItem("user_session");
        clearChatCache();
      }
      await saveItem(ADDRESS_KEY, url);
      setApiUrl(url);
      setReady(true);
    } catch {
      setError("The server address could not be saved. Try again.");
    } finally {
      setChecking(false);
    }
  }

  if (ready) return children;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      {checking && !address && !error ? (
        <ActivityIndicator
          color={colors.primary}
          accessibilityLabel="Checking server"
        />
      ) : (
        <View style={styles.form}>
          <Text style={[styles.label, { color: colors.onBackground }]}>
            Development server address
          </Text>
          <TextInput
            accessibilityLabel="API address and port"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!checking}
            onChangeText={setAddress}
            onSubmitEditing={connect}
            placeholder="192.168.1.10:3000"
            placeholderTextColor={colors.onSurfaceVariant}
            style={[
              styles.input,
              { color: colors.onSurface, borderColor: colors.outline },
            ]}
            value={address}
          />
          {error ? (
            <Text accessibilityRole="alert" style={{ color: colors.error }}>
              {error}
            </Text>
          ) : null}
          <Button
            mode="contained"
            buttonColor={colors.primary}
            textColor={colors.onPrimary}
            disabled={checking}
            loading={checking}
            onPress={connect}
          >
            Connect
          </Button>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  form: { width: "100%", maxWidth: 400, gap: 12 },
  label: { fontSize: 18, fontWeight: "600" },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16 },
});
