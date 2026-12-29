import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError } from "../../src/api";

export default function ShopDriversScreen() {
  const [connections, setConnections] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get("/shop/connections");
      setConnections(Array.isArray(data) ? data : data?.items || []);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={styles.title}>Delivery Partners</Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {connections.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No Connected Drivers Yet</Text>
          <Text style={styles.emptySub}>Approve or connect drivers from the web dashboard or pull to refresh.</Text>
        </View>
      ) : (
        connections.map((c) => (
          <View key={c.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.name}>{c.driver_name || c.driver?.full_name || "Delivery Partner"}</Text>
              <Text style={styles.status}>{c.status || "ACTIVE"}</Text>
            </View>
            <Text style={styles.muted}>{c.driver_phone || c.driver?.phone || ""}</Text>
            <Text style={styles.muted}>{c.vehicle_type || ""} {c.vehicle_registration_number || ""}</Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 52, gap: 12 },
  title: { fontSize: 22, fontWeight: "800", color: "#082E59" },
  err: { color: "#B91C1C", fontSize: 12 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 28, alignItems: "center", borderWidth: 1, borderColor: "#E2E8F0" },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: "#082E59" },
  emptySub: { fontSize: 12, color: "#64748B", marginTop: 4, textAlign: "center" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 4, borderWidth: 1, borderColor: "#E2E8F0" },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { fontSize: 14, fontWeight: "700", color: "#082E59" },
  status: { fontSize: 11, fontWeight: "700", color: "#059669", backgroundColor: "#ECFDF5", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  muted: { fontSize: 12, color: "#64748B" },
});
