import React, { useCallback, useEffect, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError, getStoredApiUrl } from "../../src/api";
import { useAuth } from "../../src/authContext";

export default function AdminOverviewScreen() {
  const { user, logout } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [apiUrl, setApiUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get("/admin/overview");
      setMetrics(data?.metrics || data || {});
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    getStoredApiUrl().then(setApiUrl);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const handleLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  const kpis: Array<[string, number, string]> = [
    ["Total Shops", metrics?.total_shops ?? 0, "#1677FF"],
    ["Active Shops", metrics?.active_shops ?? 0, "#059669"],
    ["Pending Shops", metrics?.pending_shop_registrations ?? 0, "#D97706"],
    ["Total Drivers", metrics?.total_drivers ?? 0, "#1677FF"],
    ["Online Drivers", metrics?.available_drivers ?? 0, "#059669"],
    ["Pending Drivers", metrics?.pending_driver_approvals ?? 0, "#D97706"],
    ["Total Orders", metrics?.total_orders ?? 0, "#082E59"],
    ["Delivered", metrics?.completed_deliveries ?? 0, "#059669"],
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <View style={styles.headerRow}>
        <Image source={require("../../assets/icon.png")} style={styles.logo} />
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>JalGo Admin</Text>
          <Text style={styles.sub}>{user?.email || user?.full_name}</Text>
        </View>
      </View>

      {error ? (
        <View style={styles.warnCard}>
          <Text style={styles.warnText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.grid}>
        {kpis.map(([label, val, color]) => (
          <View key={label} style={styles.kpiCard}>
            <Text style={[styles.kpiVal, { color }]}>{val}</Text>
            <Text style={styles.kpiLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Total Revenue</Text>
        <Text style={styles.revenue}>₹{Number(metrics?.total_revenue ?? 0).toFixed(2)}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Backend Connection</Text>
        <Text style={styles.muted}>{apiUrl || "Loading..."}</Text>
      </View>

      <Pressable style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 52, paddingBottom: 32, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 48, height: 48, borderRadius: 12 },
  greeting: { fontSize: 22, fontWeight: "800", color: "#082E59" },
  sub: { fontSize: 12, color: "#64748B" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kpiCard: { width: "48%", backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#E2E8F0" },
  kpiVal: { fontSize: 26, fontWeight: "800" },
  kpiLabel: { fontSize: 12, fontWeight: "600", color: "#475569", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 4, borderWidth: 1, borderColor: "#E2E8F0" },
  cardTitle: { fontSize: 13, fontWeight: "700", color: "#082E59" },
  revenue: { fontSize: 24, fontWeight: "800", color: "#059669" },
  muted: { fontSize: 12, color: "#64748B" },
  warnCard: { backgroundColor: "#FEF3C7", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#FDE68A" },
  warnText: { fontSize: 12, color: "#92400E" },
  logoutBtn: { backgroundColor: "#DC2626", paddingVertical: 14, borderRadius: 12, alignItems: "center", marginTop: 4 },
  logoutText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});
