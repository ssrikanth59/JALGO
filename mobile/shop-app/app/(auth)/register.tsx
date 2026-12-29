import React, { useState } from "react";
import { router } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/authContext";
import { getApiError } from "../../src/api";

export default function RegisterShopScreen() {
  const { registerShop } = useAuth();
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    password: "",
    shop_name: "",
    business_type: "WATER_PLANT",
    full_address: "",
    locality: "",
    city: "Hyderabad",
    state: "Telangana",
    pin_code: "",
    daily_supply_capacity: "100",
    current_stock_summary: "50",
    gst_number: "",
  });

  const set = (k: keyof typeof form, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    let cleanPhone = form.phone.replace(/\D+/g, "");
    if (cleanPhone.length === 12 && cleanPhone.startsWith("91")) cleanPhone = cleanPhone.slice(2);
    if (cleanPhone.length === 11 && cleanPhone.startsWith("0")) cleanPhone = cleanPhone.slice(1);

    if (!form.full_name || !cleanPhone || !form.email || form.password.length < 8 || !form.shop_name || !form.full_address || !form.pin_code) {
      Alert.alert("Required Fields", "Complete owner name, phone, email, password (8+ chars), shop name, address, and PIN code.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      Alert.alert("Invalid Mobile Number", "Enter a valid 10-digit Indian mobile number starting with 6-9.");
      return;
    }
    setBusy(true);
    try {
      await registerShop({
        ...form,
        phone: cleanPhone,
        email: form.email.trim().toLowerCase(),
        daily_supply_capacity: Number(form.daily_supply_capacity || 0),
        current_stock_summary: Number(form.current_stock_summary || 0),
        gst_number: form.gst_number || undefined,
        water_products_offered: ["20L_CAN", "1L_BOTTLE_CASE"],
      });
      Alert.alert("Shop Registered", "Your shop registration is submitted and pending Super Admin approval.");
      router.replace("/(tabs)/home");
    } catch (err) {
      Alert.alert("Registration Error", getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Shop Owner Registration</Text>
      <Text style={styles.sub}>Register your water plant or shop on JalGo.</Text>
      <View style={styles.card}>
        {([
          ["full_name", "Owner Full Name", "default"],
          ["phone", "Mobile Number", "phone-pad"],
          ["email", "Email Address", "email-address"],
          ["password", "Password (min 8 chars)", "default"],
          ["shop_name", "Shop / Water Plant Name", "default"],
          ["business_type", "Business Type (WATER_PLANT/DISTRIBUTOR/RETAILER)", "default"],
          ["full_address", "Full Shop Address", "default"],
          ["locality", "Area / Locality (e.g. Madhapur)", "default"],
          ["city", "City", "default"],
          ["pin_code", "PIN Code", "number-pad"],
          ["daily_supply_capacity", "Daily Supply Capacity (Cans)", "number-pad"],
          ["current_stock_summary", "Current Stock (Cans)", "number-pad"],
          ["gst_number", "GST Number (Optional)", "default"],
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
          <Text style={styles.btnText}>{busy ? "Submitting..." : "Submit Shop Registration"}</Text>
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
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, padding: 11, fontSize: 14, backgroundColor: "#F8FAFC", color: "#0F172A" },
  passwordWrap: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, backgroundColor: "#F8FAFC" },
  passwordInput: { flex: 1, padding: 11, fontSize: 14, color: "#0F172A" },
  eyeBtn: { paddingHorizontal: 12, paddingVertical: 10 },
  btn: { backgroundColor: "#1677FF", paddingVertical: 14, borderRadius: 12, alignItems: "center", marginTop: 10 },
  btnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  back: { alignItems: "center", paddingVertical: 10 },
  backText: { color: "#1677FF", fontWeight: "600", fontSize: 13 },
});
