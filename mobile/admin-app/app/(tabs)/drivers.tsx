import React, { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError } from "../../src/api";

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  APPROVED: { bg: "#DCFCE7", fg: "#15803D" },
  PENDING: { bg: "#FEF3C7", fg: "#B45309" },
  REJECTED: { bg: "#FEE2E2", fg: "#B91C1C" },
  SUSPENDED: { bg: "#E2E8F0", fg: "#334155" },
};

export default function AdminDriversScreen() {
  const [drivers, setDrivers] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get("/admin/drivers");
      setDrivers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const decide = async (driverId: string, decision: "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE") => {
    setBusyId(driverId);
    try {
      const { data } = await api.post(`/admin/drivers/${driverId}/decision`, { decision });
      Alert.alert("Success", `Driver status updated to ${data?.approval_status || decision}.`);
      await load();
    } catch (err) {
      Alert.alert("Action Failed", getApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={styles.title}>Drivers ({drivers.length})</Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {drivers.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No Drivers Registered</Text>
          <Text style={styles.emptySub}>Pull down to refresh.</Text>
        </View>
      ) : (
        drivers.map((d) => {
          const st = String(d.approval_status || "PENDING").toUpperCase();
          const badge = STATUS_STYLE[st] || STATUS_STYLE.PENDING;
          const veh = d.vehicles?.[0];
          const isBusy = busyId === d.id;
          return (
            <View key={d.id} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.name}>{d.full_name || "Driver"}</Text>
                <Text style={[styles.status, { backgroundColor: badge.bg, color: badge.fg }]}>{st}</Text>
              </View>
              <Text style={styles.text}>Phone: {d.mobile_number || "—"}</Text>
              <Text style={styles.muted}>
                {d.city || "—"}{d.email ? ` • ${d.email}` : ""}
              </Text>
              <Text style={styles.text}>
                Licence: {d.license_number || "Not provided"}
              </Text>
              {veh ? (
                <Text style={styles.muted}>
                  Vehicle: {veh.vehicle_type} • {veh.registration_number} ({veh.capacity_cans} cans)
                </Text>
              ) : null}
              {d.document_match ? (
                <View
                  style={[
                    styles.matchBadge,
                    {
                      backgroundColor: d.document_match.matched ? "#DCFCE7" : "#FEE2E2",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.matchText,
                      {
                        color: d.document_match.matched ? "#15803D" : "#B91C1C",
                      },
                    ]}
                  >
                    {d.document_match.matched ? "✓ " : "⚠ "}
                    {d.document_match.message}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                {isBusy ? (
                  <ActivityIndicator size="small" color="#1677FF" />
                ) : (
                  <>
                    {st === "PENDING" && (
                      <>
                        <Pressable style={styles.approveBtn} onPress={() => decide(d.id, "APPROVE")}>
                          <Text style={styles.btnText}>Approve</Text>
                        </Pressable>
                        <Pressable style={styles.rejectBtn} onPress={() => decide(d.id, "REJECT")}>
                          <Text style={styles.btnText}>Reject</Text>
                        </Pressable>
                      </>
                    )}
                    {st === "APPROVED" && (
                      <Pressable style={styles.suspendBtn} onPress={() => decide(d.id, "SUSPEND")}>
                        <Text style={styles.btnText}>Suspend</Text>
                      </Pressable>
                    )}
                    {st === "REJECTED" && (
                      <Pressable style={styles.approveBtn} onPress={() => decide(d.id, "APPROVE")}>
                        <Text style={styles.btnText}>Approve</Text>
                      </Pressable>
                    )}
                    {st === "SUSPENDED" && (
                      <Pressable style={styles.approveBtn} onPress={() => decide(d.id, "REACTIVATE")}>
                        <Text style={styles.btnText}>Reactivate</Text>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 52, paddingBottom: 32, gap: 12 },
  title: { fontSize: 22, fontWeight: "800", color: "#082E59" },
  err: { color: "#B91C1C", fontSize: 12 },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 28, alignItems: "center", borderWidth: 1, borderColor: "#E2E8F0" },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: "#082E59" },
  emptySub: { fontSize: 12, color: "#64748B", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 5, borderWidth: 1, borderColor: "#E2E8F0" },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  name: { fontSize: 15, fontWeight: "700", color: "#082E59", flex: 1 },
  status: { fontSize: 11, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: "hidden" },
  text: { fontSize: 13, fontWeight: "600", color: "#334155" },
  muted: { fontSize: 12, color: "#64748B" },
  matchBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginTop: 4 },
  matchText: { fontSize: 11, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 10, marginTop: 8, minHeight: 38, alignItems: "center" },
  approveBtn: { flex: 1, backgroundColor: "#059669", paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  rejectBtn: { flex: 1, backgroundColor: "#DC2626", paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  suspendBtn: { flex: 1, backgroundColor: "#475569", paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
