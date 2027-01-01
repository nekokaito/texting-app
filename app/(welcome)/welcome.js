import { useRouter } from "expo-router";
import { useTheme } from "react-native-paper";

import {
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
} from "react-native";

const welcomeImage = require("../../assets/images/icon.png");

// welcome screen
export default function WelcomeScreen() {
  const router = useRouter();

  const { dark: isDark } = useTheme();

  const colors = {
    background: isDark ? "#000000" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#000000",
    description: isDark ? "#B0B0B0" : "#667781",
    buttonBackground: isDark ? "#3D3518" : "#F9E7A0",
    buttonText: isDark ? "#F5D76E" : "#A88F00",
    link: isDark ? "#F5D76E" : "#B08A00",
  };

  // opens privacy policy
  const openPrivacyPolicy = () => {
    Linking.openURL("https://example.com/privacy");
  };

  // opens terms
  const openTerms = () => {
    Linking.openURL("https://example.com/terms");
  };

  const handleContinue = () => {
    router.replace("/phone");
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      style={{ backgroundColor: colors.background }}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
    >
      <Image source={welcomeImage} style={styles.welcome} />

      <Text
        style={[
          styles.headline,
          {
            color: colors.text,
          },
        ]}
      >
        Welcome to Texting App
      </Text>

      <Text
        style={[
          styles.description,
          {
            color: colors.description,
          },
        ]}
      >
        Read our{" "}
        <Text
          style={[
            styles.link,
            {
              color: colors.link,
            },
          ]}
          onPress={openPrivacyPolicy}
        >
          Privacy Policy
        </Text>
        . Tap Agree & Continue to accept our{" "}
        <Text
          style={[
            styles.link,
            {
              color: colors.link,
            },
          ]}
          onPress={openTerms}
        >
          Terms of Service
        </Text>
        .
      </Text>

      <TouchableOpacity
        style={[
          styles.button,
          {
            backgroundColor: colors.buttonBackground,
          },
        ]}
        onPress={handleContinue}
        activeOpacity={0.8}
      >
        <Text
          style={[
            styles.buttonText,
            {
              color: colors.buttonText,
            },
          ]}
        >
          Agree & Continue
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },

  welcome: {
    width: "80%",
    height: 300,
    borderRadius: 60,
    marginBottom: 80,
    resizeMode: "cover",
  },

  headline: {
    fontSize: 24,
    fontWeight: "bold",
    marginVertical: 20,
    textAlign: "center",
  },

  description: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 80,
    lineHeight: 21,
  },

  link: {
    fontWeight: "500",
  },

  button: {
    width: "100%",
    paddingVertical: 15,
    borderRadius: 15,
    alignItems: "center",
  },

  buttonText: {
    fontSize: 22,
    fontWeight: "500",
  },
});
