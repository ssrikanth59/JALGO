import React, { useEffect, useState } from "react";
import { router } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getStoredApiUrl } from "../../src/api";
import { useAuth } from "../../src/authContext";

export default function ShopProfileScreen() {
  const { user, logout } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [apiUrl, setApiUrl] = useState("");

  useEffect(() => {
    getStoredApiUrl().then(setApiUrl);
    api.get("/shop/profile").then((r) => setProfile(r.data)).catch(() => {});
  }, []);

  const handleLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Image source={require("../../assets/icon.png")} style={styles.logo} />
        <Text style={styles.name}>{profile?.shop_name || user?.full_name || "JalGo Shop"}</Text>
        <Text style={styles.sub}>{user?.email || user?.phone}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Owner Name</Text>
        <Text style={styles.value}>{user?.full_name}</Text>
        <Text style={styles.label}>Phone</Text>
        <Text style={styles.value}>{user?.phone}</Text>
        {profile?.full_address ? (
          <>
            <Text style={styles.label}>Address</Text>
            <Text style={styles.value}>{profile.full_address}</Text>
          </>
        ) : null}
        <Text style={styles.label}>Backend Server</Text>
        <Text style={styles.value}>{apiUrl}</Text>
      </View>

      <Pressable style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 52, gap: 16 },
  header: { alignItems: "center", gap: 6 },
  logo: { width: 80, height: 80, borderRadius: 18 },
  name: { fontSize: 20, fontWeight: "800", color: "#082E59" },
  sub: { fontSize: 13, color: "#64748B" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 18, gap: 6, borderWidth: 1, borderColor: "#E2E8F0" },
  label: { fontSize: 11, fontWeight: "700", color: "#64748B", marginTop: 6, textTransform: "uppercase" },
  value: { fontSize: 14, fontWeight: "600", color: "#0F172A" },
  logoutBtn: { backgroundColor: "#DC2626", paddingVertical: 14, borderRadius: 12, alignItems: "center" },
  logoutText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});
