import React, { useState } from "react";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { api, getApiError } from "../../src/api";
import { useAuth } from "../../src/authContext";

export default function ProfileScreen() {
  const { logout } = useAuth();
  const qc = useQueryClient();
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");

  const { data: profile } = useQuery({
    queryKey: ["driver-profile"],
    queryFn: () => api.get("/driver/profile").then((r) => r.data),
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["driver-docs"],
    queryFn: () => api.get("/documents/mine").then((r) => r.data),
  });
  const { data: connections = [] } = useQuery({
    queryKey: ["driver-connections"],
    queryFn: () => api.get("/driver/connections").then((r) => r.data),
  });
  const { data: notifs } = useQuery({
    queryKey: ["driver-notifs"],
    queryFn: () => api.get("/notifications").then((r) => r.data),
  });

  const uploadDoc = async (docType: string) => {
    const res = await DocumentPicker.getDocumentAsync({ type: ["image/*", "application/pdf"] });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const fd = new FormData();
    fd.append("document_type", docType);
    fd.append("owner_type", "DRIVER");
    fd.append("file", {
      uri: asset.uri,
      name: asset.name || "document.pdf",
      type: asset.mimeType || "application/octet-stream",
    } as any);
    try {
      await api.post("/documents/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      qc.invalidateQueries({ queryKey: ["driver-docs"] });
      Alert.alert("Uploaded", `${docType} uploaded for verification.`);
    } catch (err) {
      Alert.alert("Upload Error", getApiError(err));
    }
  };

  const submitComplaint = async () => {
    if (!subject.trim() || !description.trim()) {
      Alert.alert("Required", "Enter subject and description.");
      return;
    }
    try {
      await api.post("/driver/complaints", { category: "OTHER", subject, description });
      setSubject("");
      setDescription("");
      Alert.alert("Submitted", "Support request sent to JalGo Control.");
    } catch (err) {
      Alert.alert("Error", getApiError(err));
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <View style={styles.card}>
        <Text style={styles.title}>{profile?.full_name || "Driver"}</Text>
        <Text style={styles.sub}>{profile?.mobile_number} · {profile?.city}</Text>
        <Text style={styles.sub}>Approval: {profile?.approval_status}</Text>
        {profile?.vehicles?.[0] && (
          <Text style={styles.sub}>
            Vehicle: {profile.vehicles[0].vehicle_type} · {profile.vehicles[0].registration_number}
          </Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Upload Compliance Documents</Text>
        <View style={styles.rowWrap}>
          {["IDENTITY_PROOF", "DRIVING_LICENCE", "VEHICLE_RC"].map((dt) => (
            <Pressable key={dt} style={styles.chipBtn} onPress={() => uploadDoc(dt)}>
              <Text style={styles.chipText}>+ {dt.replaceAll("_", " ")}</Text>
            </Pressable>
          ))}
        </View>
        {docs.map((d: any) => (
          <Text key={d.id} style={styles.sub}>• {d.document_type}: {d.verification_status}</Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Shop Connections ({connections.length})</Text>
        {connections.length === 0 ? (
          <Text style={styles.sub}>No shop connections yet.</Text>
        ) : (
          connections.map((c: any) => (
            <View key={c.id} style={styles.connRow}>
              <Text style={styles.bold}>{c.shop_name} ({c.status})</Text>
              {c.status === "PENDING_DRIVER" && (
                <Pressable
                  style={styles.acceptBtn}
                  onPress={async () => {
                    await api.post(`/driver/connections/${c.id}/accept`);
                    qc.invalidateQueries({ queryKey: ["driver-connections"] });
                  }}
                >
                  <Text style={styles.acceptText}>Accept</Text>
                </Pressable>
              )}
            </View>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Notifications ({notifs?.unread_count || 0} unread)</Text>
        {(notifs?.items || []).slice(0, 5).map((n: any) => (
          <Text key={n.id} style={styles.sub}>• {n.title}: {n.message}</Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Support / Complaint</Text>
        <TextInput style={styles.input} placeholder="Subject" value={subject} onChangeText={setSubject} />
        <TextInput style={styles.input} placeholder="Describe your issue" value={description} onChangeText={setDescription} multiline />
        <Pressable style={styles.primaryBtn} onPress={submitComplaint}>
          <Text style={styles.primaryText}>Submit Support Ticket</Text>
        </Pressable>
      </View>

      <Pressable style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F4F8FC" },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: "800", color: "#082E59" },
  section: { fontSize: 14, fontWeight: "800", color: "#082E59" },
  bold: { fontWeight: "700", fontSize: 13, color: "#082E59" },
  sub: { fontSize: 12, color: "#475569" },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chipBtn: { backgroundColor: "#E0F2FE", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  chipText: { fontSize: 11, fontWeight: "700", color: "#0369A1" },
  connRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  acceptBtn: { backgroundColor: "#059669", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  acceptText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, fontSize: 13, backgroundColor: "#F8FAFC" },
  primaryBtn: { backgroundColor: "#1677FF", paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  primaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  logoutBtn: { backgroundColor: "#FEE2E2", paddingVertical: 13, borderRadius: 12, alignItems: "center" },
  logoutText: { color: "#DC2626", fontWeight: "700", fontSize: 14 },
});
