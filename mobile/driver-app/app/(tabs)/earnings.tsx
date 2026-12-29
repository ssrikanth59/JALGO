import React from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../../src/api";

export default function EarningsScreen() {
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["driver-earnings"],
    queryFn: () => api.get("/driver/earnings").then((r) => r.data),
  });

  const s = data?.summary || {};
  const items = data?.items || [];
  const payouts = data?.payouts || [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} />}
    >
      <View style={styles.row}>
        <View style={styles.kpi}><Text style={styles.lbl}>Pending</Text><Text style={styles.val}>₹{(s.pending_earnings ?? 0).toFixed(2)}</Text></View>
        <View style={styles.kpi}><Text style={styles.lbl}>Approved</Text><Text style={styles.val}>₹{(s.approved_earnings ?? 0).toFixed(2)}</Text></View>
        <View style={styles.kpi}><Text style={styles.lbl}>Paid</Text><Text style={styles.val}>₹{(s.paid_earnings ?? 0).toFixed(2)}</Text></View>
      </View>

      <Text style={styles.section}>Per-Order Earnings</Text>
      {items.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyText}>No earnings recorded yet.</Text></View>
      ) : (
        items.map((e: any) => (
          <View key={e.id} style={styles.card}>
            <View style={styles.between}>
              <Text style={styles.bold}>{e.order_number}</Text>
              <Text style={styles.amount}>₹{Number(e.total_earning).toFixed(2)}</Text>
            </View>
            <Text style={styles.sub}>Base ₹{e.base_amount} + Per Can ₹{e.per_can_amount} · {e.status}</Text>
          </View>
        ))
      )}

      <Text style={[styles.section, { marginTop: 12 }]}>Payout History</Text>
      {payouts.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyText}>No payouts processed yet.</Text></View>
      ) : (
        payouts.map((p: any) => (
          <View key={p.id} style={styles.card}>
            <View style={styles.between}>
              <Text style={styles.bold}>₹{Number(p.amount).toFixed(2)}</Text>
              <Text style={styles.sub}>{p.status}</Text>
            </View>
            {p.reference_number && <Text style={styles.sub}>Ref: {p.reference_number}</Text>}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 16, gap: 10 },
  row: { flexDirection: "row", gap: 8 },
  kpi: { flex: 1, backgroundColor: "#082E59", borderRadius: 14, padding: 12 },
  lbl: { color: "#BAE6FD", fontSize: 11, fontWeight: "600" },
  val: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", marginTop: 3 },
  section: { fontSize: 15, fontWeight: "800", color: "#082E59", marginTop: 6 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 20, alignItems: "center" },
  emptyText: { color: "#64748B", fontSize: 13 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 14, gap: 4 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bold: { fontWeight: "700", color: "#082E59", fontSize: 14 },
  amount: { fontWeight: "800", color: "#059669", fontSize: 14 },
  sub: { fontSize: 12, color: "#64748B" },
});
