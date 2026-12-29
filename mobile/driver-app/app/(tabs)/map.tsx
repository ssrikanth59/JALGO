import React, { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getApiError } from "../../src/api";
import { isBackgroundTrackingRunning, startTracking, stopTracking } from "../../src/locationTask";

export default function LiveMapScreen() {
  const qc = useQueryClient();
  const [consent, setConsent] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [mode, setMode] = useState<"NONE" | "FOREGROUND" | "BACKGROUND">("NONE");
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number; acc?: number | null; ts: string } | null>(null);

  const { data: profile } = useQuery({
    queryKey: ["driver-profile"],
    queryFn: () => api.get("/driver/profile").then((r) => r.data),
  });
  const { data: jobs } = useQuery({
    queryKey: ["driver-jobs"],
    queryFn: () => api.get("/driver/jobs").then((r) => r.data),
  });

  useEffect(() => {
    isBackgroundTrackingRunning().then((running) => {
      if (running) {
        setTracking(true);
        setMode("BACKGROUND");
      }
    });
  }, []);

  const handleStart = async () => {
    if (!consent) {
      Alert.alert("Consent Required", "Please enable consent before sharing your real GPS location.");
      return;
    }
    try {
      const activeOrderId = jobs?.assigned?.[0]?.order_id;
      const result = await startTracking(activeOrderId);
      setTracking(true);
      setMode(result.mode);
      setLastCoords({
        lat: result.latest.coords.latitude,
        lng: result.latest.coords.longitude,
        acc: result.latest.coords.accuracy,
        ts: new Date(result.latest.timestamp).toLocaleTimeString(),
      });
      qc.invalidateQueries({ queryKey: ["driver-overview"] });
      Alert.alert("GPS Active", `Real device GPS sharing started (${result.mode} mode).`);
    } catch (err) {
      Alert.alert("GPS Error", getApiError(err));
    }
  };

  const handleStop = async () => {
    try {
      await stopTracking();
      setTracking(false);
      setMode("NONE");
      qc.invalidateQueries({ queryKey: ["driver-overview"] });
    } catch (err) {
      Alert.alert("Error", getApiError(err));
    }
  };

  const activeLat = lastCoords?.lat ?? profile?.current_lat ?? 17.385;
  const activeLng = lastCoords?.lng ?? profile?.current_lng ?? 78.4867;
  const hasRealFix = lastCoords != null || (profile?.current_lat != null && profile?.current_lng != null);
  const activeJob = jobs?.assigned?.[0];

  return (
    <View style={styles.screen}>
      <MapView
        style={styles.map}
        initialRegion={{
          latitude: activeLat,
          longitude: activeLng,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        }}
        showsUserLocation
        showsMyLocationButton
      >
        {hasRealFix && (
          <Marker
            coordinate={{ latitude: activeLat, longitude: activeLng }}
            title="Your Real GPS Position"
            description={lastCoords ? `Updated ${lastCoords.ts}` : "Last stored coordinate"}
            pinColor="#1677FF"
          />
        )}
        {activeJob?.destination?.latitude != null && activeJob?.destination?.longitude != null && (
          <Marker
            coordinate={{ latitude: activeJob.destination.latitude, longitude: activeJob.destination.longitude }}
            title={`Drop: ${activeJob.order_number}`}
            description={activeJob.destination.full_address}
            pinColor="#059669"
          />
        )}
      </MapView>

      <View style={styles.panel}>
        <Text style={styles.title}>Real Device GPS Tracking</Text>
        <Text style={styles.status}>
          Status: {tracking ? `ACTIVE (${mode})` : "STOPPED"}
          {lastCoords?.acc != null ? ` · ±${Math.round(lastCoords.acc)}m` : ""}
        </Text>
        {lastCoords && (
          <Text style={styles.coords}>
            {lastCoords.lat.toFixed(5)}, {lastCoords.lng.toFixed(5)} · Last fix: {lastCoords.ts}
          </Text>
        )}
        <View style={styles.consentRow}>
          <Switch value={consent} onValueChange={setConsent} trackColor={{ true: "#1677FF" }} />
          <Text style={styles.consentText}>
            I consent to share my real GPS during active duty/deliveries.
          </Text>
        </View>
        <Pressable
          style={[styles.btn, { backgroundColor: tracking ? "#DC2626" : "#059669" }]}
          onPress={tracking ? handleStop : handleStart}
        >
          <Text style={styles.btnText}>
            {tracking ? "Pause Location Sharing" : "Start Real GPS Sharing"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  map: { flex: 1 },
  panel: {
    backgroundColor: "#FFFFFF", padding: 16, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    gap: 8, elevation: 6,
  },
  title: { fontSize: 16, fontWeight: "800", color: "#082E59" },
  status: { fontSize: 12, fontWeight: "700", color: "#1677FF" },
  coords: { fontSize: 11, color: "#475569" },
  consentRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  consentText: { flex: 1, fontSize: 12, color: "#334155" },
  btn: { paddingVertical: 13, borderRadius: 12, alignItems: "center", marginTop: 4 },
  btnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});
