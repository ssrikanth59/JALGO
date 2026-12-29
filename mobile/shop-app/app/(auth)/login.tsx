import React, { useEffect, useState } from "react";
import { Link, router } from "expo-router";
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
import { api, getApiError, getStoredApiUrl, setStoredApiUrl } from "../../src/api";
import { useAuth } from "../../src/authContext";

export default function ShopLoginScreen() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otpMode, setOtpMode] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [apiUrl, setApiUrl] = useState("");

  useEffect(() => {
    getStoredApiUrl().then(setApiUrl);
  }, []);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      Alert.alert("Missing Fields", "Enter your phone/email and password.");
      return;
    }
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      router.replace("/(tabs)/home");
    } catch (err) {
      Alert.alert("Sign In Failed", getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    if (!identifier.trim()) {
      Alert.alert("Phone Required", "Enter your mobile number.");
      return;
    }
    try {
      const { data } = await api.post("/auth/otp/send", {
        target: identifier.trim(),
        channel: "PHONE",
        purpose: "LOGIN",
      });
      Alert.alert("OTP Status", data.message || "OTP request processed.");
    } catch (err) {
      Alert.alert("OTP Error", getApiError(err));
    }
  };

  const handleVerifyOtp = async () => {
    try {
      await api.post("/auth/otp/verify", {
        target: identifier.trim(),
        code: otpCode.trim(),
        purpose: "LOGIN",
      });
      Alert.alert("Verified", "Phone verified successfully.");
    } catch (err) {
      Alert.alert("Verification Failed", getApiError(err));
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
          <Text style={styles.title}>JalGo Shop</Text>
          <Text style={styles.tagline}>Manage Water Orders, Inventory & Drivers</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.modeRow}>
            <Pressable style={[styles.modeBtn, !otpMode && styles.modeBtnActive]} onPress={() => setOtpMode(false)}>
              <Text style={[styles.modeText, !otpMode && styles.modeTextActive]}>Password Login</Text>
            </Pressable>
            <Pressable style={[styles.modeBtn, otpMode && styles.modeBtnActive]} onPress={() => setOtpMode(true)}>
              <Text style={[styles.modeText, otpMode && styles.modeTextActive]}>OTP Verify</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>{otpMode ? "Mobile Number" : "Phone Number or Email"}</Text>
          <TextInput
            style={styles.input}
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="owner@example.com or 9849000000"
            autoCapitalize="none"
            keyboardType={otpMode ? "phone-pad" : "default"}
          />

          {!otpMode ? (
            <>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter password"
                  secureTextEntry={!showPassword}
                />
                <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.eyeBtn} hitSlop={8}>
                  <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color="#64748B" />
                </Pressable>
              </View>
              <Pressable style={styles.primaryBtn} onPress={handleLogin} disabled={busy}>
                <Text style={styles.primaryBtnText}>{busy ? "Signing In..." : "Sign In"}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable style={styles.secondaryBtn} onPress={handleSendOtp}>
                <Text style={styles.secondaryBtnText}>Send OTP (MSG91)</Text>
              </Pressable>
              <Text style={styles.label}>6-Digit OTP</Text>
              <TextInput
                style={styles.input}
                value={otpCode}
                onChangeText={setOtpCode}
                placeholder="Enter OTP"
                keyboardType="number-pad"
              />
              <Pressable style={styles.primaryBtn} onPress={handleVerifyOtp}>
                <Text style={styles.primaryBtnText}>Verify Phone OTP</Text>
              </Pressable>
            </>
          )}

          <Link href="/(auth)/register" asChild>
            <Pressable style={styles.linkWrap}>
              <Text style={styles.linkText}>New Shop Owner? Register Your Shop</Text>
            </Pressable>
          </Link>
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
  modeRow: { flexDirection: "row", backgroundColor: "#F1F5F9", borderRadius: 12, padding: 4, marginBottom: 6 },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: "center" },
  modeBtnActive: { backgroundColor: "#1677FF" },
  modeText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  modeTextActive: { color: "#FFFFFF" },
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
  linkWrap: { alignItems: "center", paddingTop: 10 },
  linkText: { color: "#1677FF", fontSize: 13, fontWeight: "700" },
  serverToggle: { alignItems: "center", paddingVertical: 4 },
  serverToggleText: { color: "#7DD3FC", fontSize: 11, fontWeight: "600" },
});
