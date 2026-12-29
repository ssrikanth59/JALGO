import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { api, getApiError } from "../../src/api";

const NEXT_STEP: Record<string, string> = {
  ACCEPTED: "REACHED_SHOP",
  REACHED_SHOP: "PICKED_UP",
  PICKED_UP: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "REACHED_CUSTOMER",
  REACHED_CUSTOMER: "DELIVERED",
};

export default function JobsScreen() {
  const qc = useQueryClient();
  const [recipient, setRecipient] = useState("");
  const [emptyCans, setEmptyCans] = useState("0");

  const { data, isFetching, refetch } = useQuery({
    queryKey: ["driver-jobs"],
    queryFn: () => api.get("/driver/jobs").then((r) => r.data),
    refetchInterval: 15000,
  });

  const accept = async (orderId: string) => {
    try {
      await api.post(`/driver/jobs/${orderId}/accept`);
      qc.invalidateQueries({ queryKey: ["driver-jobs"] });
      qc.invalidateQueries({ queryKey: ["driver-overview"] });
      Alert.alert("Accepted", "Delivery job accepted and locked to your account.");
    } catch (err) {
      Alert.alert("Error", getApiError(err));
    }
  };

  const advance = async (orderId: string, newStatus: string) => {
    try {
      await api.post(`/driver/jobs/${orderId}/status`, {
        new_status: newStatus,
        recipient_name: newStatus === "DELIVERED" ? recipient || undefined : undefined,
        empty_cans_returned: newStatus === "DELIVERED" ? Number(emptyCans || 0) : 0,
      });
      qc.invalidateQueries({ queryKey: ["driver-jobs"] });
      qc.invalidateQueries({ queryKey: ["driver-earnings"] });
      qc.invalidateQueries({ queryKey: ["driver-overview"] });
      Alert.alert("Updated", `Order moved to ${newStatus.replaceAll("_", " ")}.`);
    } catch (err) {
      Alert.alert("Transition Rejected", getApiError(err));
    }
  };

  const navigateMaps = (lat?: number | null, lng?: number | null) => {
    if (lat == null || lng == null) {
      Alert.alert("No Coordinates", "Destination coordinates are not saved for this order.");
      return;
    }
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`);
  };

  const assigned = data?.assigned || [];
  const available = data?.available || [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} />}
    >
      <Text style={styles.section}>Assigned Jobs ({assigned.length})</Text>
      {assigned.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyText}>No active assigned deliveries.</Text></View>
      ) : (
        assigned.map((j: any) => {
          const next = NEXT_STEP[j.assignment_status];
          return (
            <View key={j.order_id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.orderNo}>{j.order_number}</Text>
                <Text style={styles.badge}>{j.assignment_status.replaceAll("_", " ")}</Text>
              </View>
              <Text style={styles.meta}>Pickup: {j.pickup?.shop_name} — {j.pickup?.address}</Text>
              <Text style={styles.meta}>Drop: {j.destination?.full_address}</Text>
              <Text style={styles.earn}>
                {j.total_cans_qty} cans · Est. Earning: ₹{Number(j.estimated_earning || 0).toFixed(2)}
              </Text>

              <View style={styles.actions}>
                {j.assignment_status === "ASSIGNED" && (
                  <Pressable style={[styles.btn, { backgroundColor: "#059669" }]} onPress={() => accept(j.order_id)}>
                    <Text style={styles.btnText}>Accept Job</Text>
                  </Pressable>
                )}
                {next && next !== "DELIVERED" && (
                  <Pressable style={styles.btn} onPress={() => advance(j.order_id, next)}>
                    <Text style={styles.btnText}>Mark {next.replaceAll("_", " ")}</Text>
                  </Pressable>
                )}
                <Pressable style={[styles.btn, { backgroundColor: "#082E59" }]} onPress={() => navigateMaps(j.destination?.latitude, j.destination?.longitude)}>
                  <Text style={styles.btnText}>Google Maps Nav</Text>
                </Pressable>
              </View>

              {next === "DELIVERED" && (
                <View style={styles.podBox}>
                  <Text style={styles.podTitle}>Proof of Delivery</Text>
                  <TextInput style={styles.input} placeholder="Recipient Name" value={recipient} onChangeText={setRecipient} />
                  <TextInput style={styles.input} placeholder="Empty Cans Returned" value={emptyCans} onChangeText={setEmptyCans} keyboardType="number-pad" />
                  <Pressable style={[styles.btn, { backgroundColor: "#059669" }]} onPress={() => advance(j.order_id, "DELIVERED")}>
                    <Text style={styles.btnText}>Confirm Delivered</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })
      )}

      <Text style={[styles.section, { marginTop: 12 }]}>Available Offers ({available.length})</Text>
      {available.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyText}>No open job offers from connected shops.</Text></View>
      ) : (
        available.map((j: any) => (
          <View key={j.order_id} style={styles.card}>
            <Text style={styles.orderNo}>{j.order_number} · {j.total_cans_qty} cans</Text>
            <Text style={styles.meta}>{j.pickup?.shop_name} → {j.destination?.full_address}</Text>
            <Pressable style={[styles.btn, { backgroundColor: "#059669", marginTop: 6 }]} onPress={() => accept(j.order_id)}>
              <Text style={styles.btnText}>Accept Offer (₹{Number(j.estimated_earning || 0).toFixed(2)})</Text>
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 16, gap: 10 },
  section: { fontSize: 15, fontWeight: "800", color: "#082E59" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 20, alignItems: "center" },
  emptyText: { color: "#64748B", fontSize: 13 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 15, gap: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderNo: { fontSize: 15, fontWeight: "800", color: "#082E59" },
  badge: { fontSize: 10, fontWeight: "700", backgroundColor: "#E0F2FE", color: "#0369A1", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  meta: { fontSize: 12, color: "#475569" },
  earn: { fontSize: 12, fontWeight: "700", color: "#059669" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  btn: { backgroundColor: "#1677FF", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  btnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  podBox: { marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#E2E8F0", gap: 8 },
  podTitle: { fontSize: 12, fontWeight: "700", color: "#082E59" },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 9, fontSize: 13, backgroundColor: "#F8FAFC" },
});
