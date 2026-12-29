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

export default function AdminShopsScreen() {
  const [shops, setShops] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get("/admin/shops");
      setShops(Array.isArray(data) ? data : []);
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

  const decide = async (shopId: string, decision: "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE") => {
    setBusyId(shopId);
    try {
      const { data } = await api.post(`/admin/shops/${shopId}/decision`, { decision });
      Alert.alert("Success", `Shop status updated to ${data?.approval_status || decision}.`);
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
      <Text style={styles.title}>Shops ({shops.length})</Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {shops.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No Shops Registered</Text>
          <Text style={styles.emptySub}>Pull down to refresh.</Text>
        </View>
      ) : (
        shops.map((s) => {
          const st = String(s.approval_status || "PENDING").toUpperCase();
          const badge = STATUS_STYLE[st] || STATUS_STYLE.PENDING;
          const isBusy = busyId === s.id;
          return (
            <View key={s.id} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.name}>{s.shop_name || "Shop"}</Text>
                <Text style={[styles.status, { backgroundColor: badge.bg, color: badge.fg }]}>{st}</Text>
              </View>
              <Text style={styles.text}>Owner: {s.owner_name || "—"}</Text>
              <Text style={styles.muted}>Phone: {s.mobile_number || "—"}{s.email ? ` • ${s.email}` : ""}</Text>
              <Text style={styles.muted}>{s.full_address || `${s.city || ""}, ${s.state || ""}`}</Text>

              <View style={styles.actions}>
                {isBusy ? (
                  <ActivityIndicator size="small" color="#1677FF" />
                ) : (
                  <>
                    {st === "PENDING" && (
                      <>
                        <Pressable style={styles.approveBtn} onPress={() => decide(s.id, "APPROVE")}>
                          <Text style={styles.btnText}>Approve</Text>
                        </Pressable>
                        <Pressable style={styles.rejectBtn} onPress={() => decide(s.id, "REJECT")}>
                          <Text style={styles.btnText}>Reject</Text>
                        </Pressable>
                      </>
                    )}
                    {st === "APPROVED" && (
                      <Pressable style={styles.suspendBtn} onPress={() => decide(s.id, "SUSPEND")}>
                        <Text style={styles.btnText}>Suspend</Text>
                      </Pressable>
                    )}
                    {st === "REJECTED" && (
                      <Pressable style={styles.approveBtn} onPress={() => decide(s.id, "APPROVE")}>
                        <Text style={styles.btnText}>Approve</Text>
                      </Pressable>
                    )}
                    {st === "SUSPENDED" && (
                      <Pressable style={styles.approveBtn} onPress={() => decide(s.id, "REACTIVATE")}>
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
  actions: { flexDirection: "row", gap: 10, marginTop: 8, minHeight: 38, alignItems: "center" },
  approveBtn: { flex: 1, backgroundColor: "#059669", paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  rejectBtn: { flex: 1, backgroundColor: "#DC2626", paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  suspendBtn: { flex: 1, backgroundColor: "#475569", paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
