import React from "react";
import { Redirect } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../src/authContext";

export default function IndexGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#38BDF8" />
        <Text style={styles.text}>Loading JalGo Partner...</Text>
      </View>
    );
  }
  return <Redirect href={user ? "/(tabs)/home" : "/(auth)/login"} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#082E59", alignItems: "center", justifyContent: "center", gap: 12 },
  text: { color: "#E0F2FE", fontSize: 14, fontWeight: "600" },
});
