import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError } from "../../src/api";
import { useAuth } from "../../src/authContext";

export default function ShopOverviewScreen() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get("/shop/overview");
      setOverview(data);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const metrics = [
    ["Total Orders", overview?.total_orders ?? overview?.orders_count ?? 0],
    ["Active Orders", overview?.active_orders ?? overview?.pending_orders ?? 0],
    ["Delivered", overview?.delivered_orders ?? 0],
    ["Connected Drivers", overview?.connected_drivers ?? 0],
    ["Products", overview?.products_count ?? 0],
    ["Revenue (₹)", overview?.total_revenue ?? overview?.revenue ?? 0],
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={styles.greeting}>Welcome, {user?.full_name || "Shop Owner"}</Text>
      <Text style={styles.sub}>JalGo Shop Overview — pull down to refresh</Text>

      {error ? (
        <View style={styles.warnCard}>
          <Text style={styles.warnTitle}>Notice</Text>
          <Text style={styles.warnText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.grid}>
        {metrics.map(([label, val]) => (
          <View key={String(label)} style={styles.kpiCard}>
            <Text style={styles.kpiVal}>{String(val)}</Text>
            <Text style={styles.kpiLabel}>{String(label)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Approval Status</Text>
        <Text style={styles.badge}>
          {overview?.approval_status || user?.account_status || "ACTIVE"}
        </Text>
        <Text style={styles.muted}>
          Once Super Admin approves your shop, you can receive orders, assign drivers, and track deliveries live.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 52, gap: 14 },
  greeting: { fontSize: 22, fontWeight: "800", color: "#082E59" },
  sub: { fontSize: 12, color: "#64748B", marginTop: -8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kpiCard: { width: "48%", backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#E2E8F0" },
  kpiVal: { fontSize: 24, fontWeight: "800", color: "#1677FF" },
  kpiLabel: { fontSize: 12, fontWeight: "600", color: "#475569", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 18, gap: 8, borderWidth: 1, borderColor: "#E2E8F0" },
  cardTitle: { fontSize: 14, fontWeight: "700", color: "#082E59" },
  badge: { alignSelf: "flex-start", backgroundColor: "#DBEAFE", color: "#1D4ED8", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, fontSize: 12, fontWeight: "700" },
  muted: { fontSize: 12, color: "#64748B", lineHeight: 18 },
  warnCard: { backgroundColor: "#FEF3C7", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#FDE68A" },
  warnTitle: { fontSize: 13, fontWeight: "700", color: "#92400E" },
  warnText: { fontSize: 12, color: "#92400E", marginTop: 2 },
});
