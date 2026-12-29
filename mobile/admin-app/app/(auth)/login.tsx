import React, { useEffect, useState } from "react";
import { router } from "expo-router";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getApiError, getStoredApiUrl, setStoredApiUrl } from "../../src/api";
import { useAuth } from "../../src/authContext";

export default function AdminLoginScreen() {
  const { login, logout } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [apiUrl, setApiUrl] = useState("");

  useEffect(() => {
    getStoredApiUrl().then(setApiUrl);
  }, []);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      Alert.alert("Missing Fields", "Enter your admin email/phone and password.");
      return;
    }
    setBusy(true);
    try {
      const user = await login(identifier.trim(), password);
      const isAdmin = (user.roles || []).some((r) => r.includes("ADMIN"));
      if (!isAdmin) {
        await logout();
        Alert.alert("Access Denied", "This app is restricted to JalGo Admin accounts.");
        return;
      }
      router.replace("/(tabs)/home");
    } catch (err) {
      Alert.alert("Sign In Failed", getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const saveServer = async () => {
    if (!apiUrl.trim().startsWith("http")) {
      Alert.alert("Invalid URL", "Use a valid http(s):// backend URL ending in /api/v1");
      return;
    }
    await setStoredApiUrl(apiUrl);
    setShowServer(false);
    Alert.alert("Backend Updated", "API URL saved securely.");
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandWrap}>
          <Image source={require("../../assets/icon.png")} style={styles.logo} />
          <Text style={styles.title}>JalGo Admin</Text>
          <Text style={styles.tagline}>Super Admin Control Panel — Login Only</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Admin Email or Phone</Text>
          <TextInput
            style={styles.input}
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="adminsrikanth21@gmail.com"
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.label}>Password</Text>
          <View style={styles.passwordWrap}>
            <TextInput
              style={styles.passwordInput}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter admin password"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.eyeBtn} hitSlop={8}>
              <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color="#64748B" />
            </Pressable>
          </View>

          <Pressable style={styles.primaryBtn} onPress={handleLogin} disabled={busy}>
            <Text style={styles.primaryBtnText}>{busy ? "Signing In..." : "Sign In to Admin"}</Text>
          </Pressable>
        </View>

        <Pressable onPress={() => setShowServer((s) => !s)} style={styles.serverToggle}>
          <Text style={styles.serverToggleText}>Configure Backend API URL</Text>
        </Pressable>
        {showServer && (
          <View style={styles.card}>
            <Text style={styles.label}>FastAPI Base URL</Text>
            <TextInput style={styles.input} value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" />
            <Pressable style={styles.secondaryBtn} onPress={saveServer}>
              <Text style={styles.secondaryBtnText}>Save Server URL</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0a1124" },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 16 },
  brandWrap: { alignItems: "center", marginBottom: 8 },
  logo: { width: 88, height: 88, borderRadius: 20, marginBottom: 10 },
  title: { fontSize: 28, fontWeight: "800", color: "#FFFFFF" },
  tagline: { fontSize: 12, color: "#BAE6FD", marginTop: 2 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 20, gap: 10 },
  label: { fontSize: 12, fontWeight: "600", color: "#334155", marginTop: 2 },
  input: {
    borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 11, fontSize: 14, color: "#0F172A", backgroundColor: "#F8FAFC",
  },
  passwordWrap: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#CBD5E1",
    borderRadius: 12, backgroundColor: "#F8FAFC",
  },
  passwordInput: { flex: 1, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14, color: "#0F172A" },
  eyeBtn: { paddingHorizontal: 12, paddingVertical: 10 },
  primaryBtn: { backgroundColor: "#1677FF", paddingVertical: 13, borderRadius: 12, alignItems: "center", marginTop: 6 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  secondaryBtn: { backgroundColor: "#E0F2FE", paddingVertical: 11, borderRadius: 12, alignItems: "center" },
  secondaryBtnText: { color: "#082E59", fontSize: 13, fontWeight: "700" },
  serverToggle: { alignItems: "center", paddingVertical: 4 },
  serverToggleText: { color: "#7DD3FC", fontSize: 11, fontWeight: "600" },
});
