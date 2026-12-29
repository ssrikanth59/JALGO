import React, { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, getApiError } from "../../src/api";

export default function AdminConnectScreen() {
  const [shops, setShops] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [connections, setConnections] = useState<any[]>([]);
  const [selectedShop, setSelectedShop] = useState<string | null>(null);
  const [selectedDriver, setSelectedDriver] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [sRes, dRes, cRes] = await Promise.all([
        api.get("/admin/shops"),
        api.get("/admin/drivers"),
        api.get("/admin/connections"),
      ]);
      const shopList = Array.isArray(sRes.data) ? sRes.data : [];
      const driverList = Array.isArray(dRes.data) ? dRes.data : [];
      setShops(shopList.filter((s: any) => s.approval_status === "APPROVED"));
      setDrivers(driverList.filter((d: any) => d.approval_status === "APPROVED"));
      setConnections(Array.isArray(cRes.data) ? cRes.data : []);
    } catch (err) {
      Alert.alert("Load Error", getApiError(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const connect = async () => {
    if (!selectedShop || !selectedDriver) {
      Alert.alert("Select Both", "Choose an approved shop and an approved driver to connect.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/admin/connections", {
        shop_id: selectedShop,
        driver_id: selectedDriver,
        notes: "Connected via JalGo Admin app",
      });
      Alert.alert("Connected", "Shop and driver are now connected!");
      setSelectedShop(null);
      setSelectedDriver(null);
      await load();
    } catch (err) {
      Alert.alert("Connect Failed", getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (connId: string) => {
    try {
      await api.delete(`/admin/connections/${connId}`);
      Alert.alert("Removed", "Connection removed.");
      await load();
    } catch (err) {
      Alert.alert("Error", getApiError(err));
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={styles.title}>Connect Shops & Drivers</Text>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Select Approved Shop</Text>
        {shops.length === 0 ? (
          <Text style={styles.muted}>No approved shops yet. Approve a shop in the Shops tab first.</Text>
        ) : (
          shops.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => setSelectedShop(s.id)}
              style={[styles.pickItem, selectedShop === s.id && styles.pickItemActive]}
            >
              <Text style={[styles.pickText, selectedShop === s.id && styles.pickTextActive]}>
                {s.shop_name} ({s.owner_name})
              </Text>
            </Pressable>
          ))
        )}

        <Text style={[styles.sectionTitle, { marginTop: 10 }]}>2. Select Approved Driver</Text>
        {drivers.length === 0 ? (
          <Text style={styles.muted}>No approved drivers yet. Approve a driver in the Drivers tab first.</Text>
        ) : (
          drivers.map((d) => (
            <Pressable
              key={d.id}
              onPress={() => setSelectedDriver(d.id)}
              style={[styles.pickItem, selectedDriver === d.id && styles.pickItemActive]}
            >
              <Text style={[styles.pickText, selectedDriver === d.id && styles.pickTextActive]}>
                {d.full_name} ({d.mobile_number})
              </Text>
            </Pressable>
          ))
        )}

        <Pressable style={styles.connectBtn} onPress={connect} disabled={busy}>
          <Text style={styles.connectText}>{busy ? "Connecting..." : "Connect Shop & Driver"}</Text>
        </Pressable>
      </View>

      <Text style={styles.subHeading}>Active Connections ({connections.length})</Text>
      {connections.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.muted}>No shop-driver connections yet.</Text>
        </View>
      ) : (
        connections.map((c) => (
          <View key={c.id} style={styles.connCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.connTitle}>{c.shop_name} ↔ {c.driver_name}</Text>
              <Text style={styles.muted}>Status: {c.status}</Text>
            </View>
            <Pressable style={styles.delBtn} onPress={() => disconnect(c.id)}>
              <Text style={styles.delText}>Remove</Text>
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 20, paddingTop: 52, paddingBottom: 32, gap: 12 },
  title: { fontSize: 22, fontWeight: "800", color: "#082E59" },
  subHeading: { fontSize: 16, fontWeight: "700", color: "#082E59", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: "#E2E8F0" },
  sectionTitle: { fontSize: 13, fontWeight: "700", color: "#334155" },
  pickItem: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#F8FAFC" },
  pickItemActive: { borderColor: "#1677FF", backgroundColor: "#EFF6FF" },
  pickText: { fontSize: 13, fontWeight: "600", color: "#334155" },
  pickTextActive: { color: "#1677FF", fontWeight: "700" },
  connectBtn: { backgroundColor: "#1677FF", paddingVertical: 13, borderRadius: 12, alignItems: "center", marginTop: 8 },
  connectText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 20, alignItems: "center", borderWidth: 1, borderColor: "#E2E8F0" },
  connCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#E2E8F0", gap: 10 },
  connTitle: { fontSize: 14, fontWeight: "700", color: "#082E59" },
  muted: { fontSize: 12, color: "#64748B" },
  delBtn: { backgroundColor: "#FEE2E2", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  delText: { color: "#B91C1C", fontSize: 12, fontWeight: "700" },
});
