import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError } from "../../src/api";

export default function HomeScreen() {
  const qc = useQueryClient();
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["driver-overview"],
    queryFn: () => api.get("/driver/overview").then((r) => r.data),
    refetchInterval: 20000,
  });

  const setDuty = async (status: string, action?: string) => {
    try {
      await api.post("/driver/availability", { availability_status: status, action });
      qc.invalidateQueries({ queryKey: ["driver-overview"] });
      Alert.alert("Status Updated", `Duty status is now ${status}.`);
    } catch (err) {
      Alert.alert("Cannot Change Status", getApiError(err));
    }
  };

  const m = data?.metrics || {};
  const approved = data?.approval_status === "APPROVED";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} />}
    >
      <View style={styles.banner}>
        <Text style={styles.greeting}>Hello, {data?.driver_name || "Partner"}</Text>
        <Text style={styles.status}>
          Account: {data?.approval_status || "LOADING"} · Duty: {data?.availability_status || "OFFLINE"}
        </Text>
        <Text style={styles.gps}>
          GPS Sharing: {data?.is_sharing_location ? "ACTIVE" : "PAUSED"}
        </Text>
      </View>

      {!approved && data?.approval_status && (
        <View style={styles.warnCard}>
          <Text style={styles.warnTitle}>Verification Pending</Text>
          <Text style={styles.warnText}>
            Upload your ID, Driving Licence, and Vehicle RC in Profile. You can go online once Super Admin approves your account.
          </Text>
        </View>
      )}

      <View style={styles.row}>
        <Pressable style={[styles.dutyBtn, { backgroundColor: "#059669" }]} onPress={() => setDuty("AVAILABLE", "START_SHIFT")}>
          <Text style={styles.dutyText}>Go Online / Start Shift</Text>
        </Pressable>
        <Pressable style={[styles.dutyBtn, { backgroundColor: "#475569" }]} onPress={() => setDuty("OFFLINE", "END_SHIFT")}>
          <Text style={styles.dutyText}>Go Offline / End Shift</Text>
        </Pressable>
      </View>

      <View style={styles.grid}>
        {[
          ["Today's Deliveries", String(m.todays_deliveries ?? 0)],
          ["Assigned Jobs", String(m.assigned_jobs ?? 0)],
          ["Available Offers", String(m.available_jobs ?? 0)],
          ["Completed Total", String(m.completed_jobs ?? 0)],
          ["Daily Earnings", `₹${(m.daily_earnings ?? 0).toFixed(2)}`],
          ["Weekly Earnings", `₹${(m.weekly_earnings ?? 0).toFixed(2)}`],
          ["Monthly Earnings", `₹${(m.monthly_earnings ?? 0).toFixed(2)}`],
          ["Failed Deliveries", String(m.failed_deliveries ?? 0)],
        ].map(([label, val]) => (
          <View key={label} style={styles.kpi}>
            <Text style={styles.kpiLabel}>{label}</Text>
            <Text style={styles.kpiValue}>{val}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 16, gap: 14 },
  banner: { backgroundColor: "#082E59", borderRadius: 18, padding: 18, gap: 4 },
  greeting: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  status: { color: "#BAE6FD", fontSize: 12, fontWeight: "600" },
  gps: { color: "#38BDF8", fontSize: 12, fontWeight: "700", marginTop: 4 },
  warnCard: { backgroundColor: "#FEF3C7", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#FCD34D" },
  warnTitle: { fontWeight: "800", color: "#92400E", fontSize: 13 },
  warnText: { color: "#78350F", fontSize: 12, marginTop: 3 },
  row: { flexDirection: "row", gap: 10 },
  dutyBtn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: "center" },
  dutyText: { color: "#FFFFFF", fontWeight: "700", fontSize: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpi: { width: "48.4%", backgroundColor: "#FFFFFF", borderRadius: 16, padding: 14, elevation: 1 },
  kpiLabel: { fontSize: 11, color: "#64748B", fontWeight: "600" },
  kpiValue: { fontSize: 20, fontWeight: "800", color: "#082E59", marginTop: 4 },
});
