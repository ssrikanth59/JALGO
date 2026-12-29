import React, { useState } from "react";
import { router } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/authContext";
import { getApiError } from "../../src/api";

export default function RegisterDriverScreen() {
  const { registerDriver } = useAuth();
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    password: "",
    address: "",
    city: "Hyderabad",
    state: "Telangana",
    pin_code: "",
    vehicle_type: "AUTO",
    vehicle_registration_number: "",
    vehicle_capacity_cans: "20",
    license_number: "",
    preferred_location: "",
    employment_type: "FULL_TIME",
  });

  const set = (k: keyof typeof form, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const normalizePhone = (raw: string) => {
    let d = raw.replace(/\D+/g, "");
    if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    return d;
  };

  const canonicalState = (code: string) => (code === "TG" ? "TS" : code);

  const submit = async () => {
    const cleanPhone = normalizePhone(form.phone);
    const cleanReg = form.vehicle_registration_number.replace(/[\s\-_/]+/g, "").toUpperCase();
    const cleanDl = form.license_number.replace(/[\s\-_/]+/g, "").toUpperCase();

    if (!form.full_name.trim() || !cleanPhone || form.password.length < 8 || !form.address.trim() || !cleanReg || !cleanDl) {
      Alert.alert(
        "Required Fields",
        "Complete name, mobile number, password (8+ chars), address, vehicle registration number, and driving licence number."
      );
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      Alert.alert("Invalid Mobile Number", "Enter a valid 10-digit Indian mobile number starting with 6-9.");
      return;
    }
    const isBh = /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(cleanReg);
    const isVehValid = isBh || /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(cleanReg);
    if (!isVehValid) {
      Alert.alert("Invalid Vehicle Number", "Enter a valid Indian registration number (e.g. TS09AB1234 or TG09AB1234).");
      return;
    }
    const isDlValid = /^[A-Z]{2}\d{2}(?:19|20)\d{2}\d{7}$/.test(cleanDl) || /^[A-Z]{2}\d{2}[A-Z0-9]{9,13}$/.test(cleanDl);
    if (!isDlValid) {
      Alert.alert("Invalid Licence Number", "Enter a valid Indian driving licence number (e.g. TS0920200012345).");
      return;
    }
    if (!isBh && canonicalState(cleanDl.slice(0, 2)) !== canonicalState(cleanReg.slice(0, 2))) {
      Alert.alert(
        "State Code Mismatch",
        `Your driving licence state (${cleanDl.slice(0, 2)}) must match your vehicle registration state (${cleanReg.slice(0, 2)}).`
      );
      return;
    }

    setBusy(true);
    try {
      await registerDriver({
        ...form,
        phone: cleanPhone,
        vehicle_registration_number: cleanReg,
        license_number: cleanDl,
        email: form.email || undefined,
        vehicle_capacity_cans: Number(form.vehicle_capacity_cans || 10),
      });
      Alert.alert("Submitted", "Your registration is pending Super Admin verification.");
      router.replace("/(tabs)/home");
    } catch (err) {
      Alert.alert("Registration Error", getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <Text style={styles.heading}>Delivery Partner Registration</Text>
      <Text style={styles.sub}>Connect with verified water shops across Hyderabad.</Text>
      <View style={styles.card}>
        {([
          ["full_name", "Full Name", "default"],
          ["phone", "Mobile Number", "phone-pad"],
          ["email", "Email (Optional)", "email-address"],
          ["password", "Password (min 8 chars)", "default"],
          ["address", "Current Address", "default"],
          ["city", "City", "default"],
          ["pin_code", "PIN Code", "number-pad"],
          ["preferred_location", "Preferred Area (e.g. Madhapur)", "default"],
          ["vehicle_type", "Vehicle Type (BIKE/AUTO/MINI_TRUCK)", "default"],
          ["vehicle_registration_number", "Vehicle Reg. Number (e.g. TS09AB1234)", "default"],
          ["vehicle_capacity_cans", "Vehicle Capacity (Cans)", "number-pad"],
          ["license_number", "Driving Licence Number", "default"],
        ] as const).map(([key, label, kb]) => (
          <View key={key}>
            <Text style={styles.label}>{label}</Text>
            {key === "password" ? (
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  value={form[key]}
                  onChangeText={(v) => set(key, v)}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.eyeBtn} hitSlop={8}>
                  <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color="#64748B" />
                </Pressable>
              </View>
            ) : (
              <TextInput
                style={styles.input}
                value={form[key]}
                onChangeText={(v) => set(key, v)}
                keyboardType={kb}
                autoCapitalize={key === "email" ? "none" : "sentences"}
              />
            )}
          </View>
        ))}

        <Pressable style={styles.btn} onPress={submit} disabled={busy}>
          <Text style={styles.btnText}>{busy ? "Submitting..." : "Submit Registration"}</Text>
        </Pressable>
        <Pressable style={styles.back} onPress={() => router.back()}>
          <Text style={styles.backText}>Back to Login</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 50, paddingBottom: 40 },
  heading: { fontSize: 24, fontWeight: "800", color: "#082E59" },
  sub: { fontSize: 13, color: "#64748B", marginBottom: 16, marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18, gap: 10 },
  label: { fontSize: 12, fontWeight: "600", color: "#334155", marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, padding: 11, fontSize: 14, backgroundColor: "#F8FAFC" },
  passwordWrap: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, backgroundColor: "#F8FAFC" },
  passwordInput: { flex: 1, padding: 11, fontSize: 14, color: "#0F172A" },
  eyeBtn: { paddingHorizontal: 12, paddingVertical: 10 },
  btn: { backgroundColor: "#1677FF", paddingVertical: 14, borderRadius: 12, alignItems: "center", marginTop: 10 },
  btnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  back: { alignItems: "center", paddingVertical: 10 },
  backText: { color: "#1677FF", fontWeight: "600", fontSize: 13 },
});
