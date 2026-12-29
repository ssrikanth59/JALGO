import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError } from "../../src/api";

export default function ShopOrdersScreen() {
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get("/shop/orders");
      setOrders(Array.isArray(data) ? data : data?.items || []);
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
      <Text style={styles.title}>Orders</Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {orders.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No Orders Yet</Text>
          <Text style={styles.emptySub}>Pull down to refresh when new orders arrive.</Text>
        </View>
      ) : (
        orders.map((o) => (
          <View key={o.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.orderCode}>{o.order_number || o.id?.slice(0, 8)}</Text>
              <Text style={styles.status}>{o.order_status || o.status || "PENDING"}</Text>
            </View>
            <Text style={styles.text}>{o.customer_name || "Customer"} — {o.customer_phone || ""}</Text>
            <Text style={styles.muted}>{o.delivery_address || ""}</Text>
            <Text style={styles.amount}>₹{o.total_amount ?? 0}</Text>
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
  emptySub: { fontSize: 12, color: "#64748B", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 4, borderWidth: 1, borderColor: "#E2E8F0" },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderCode: { fontSize: 14, fontWeight: "700", color: "#082E59" },
  status: { fontSize: 11, fontWeight: "700", color: "#1677FF", backgroundColor: "#EFF6FF", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  text: { fontSize: 13, fontWeight: "600", color: "#334155" },
  muted: { fontSize: 12, color: "#64748B" },
  amount: { fontSize: 14, fontWeight: "800", color: "#059669", marginTop: 4 },
});
