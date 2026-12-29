import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as SecureStore from "expo-secure-store";
import { api } from "./api";

export const JALGO_BG_LOCATION_TASK = "JALGO_BACKGROUND_GPS_TASK";
const QUEUE_KEY = "jalgo_pending_gps_fixes";

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  speed_mps: number | null;
  heading: number | null;
  order_id: string | null;
  source: string;
  recorded_at: string;
}

async function enqueueFix(fix: GpsFix) {
  try {
    const raw = await SecureStore.getItemAsync(QUEUE_KEY);
    const list: GpsFix[] = raw ? JSON.parse(raw) : [];
    list.push(fix);
    // Cap offline buffer to last 20 real GPS fixes to respect SecureStore size limits
    const trimmed = list.slice(-20);
    await SecureStore.setItemAsync(QUEUE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

export async function flushPendingGpsFixes(): Promise<number> {
  try {
    const raw = await SecureStore.getItemAsync(QUEUE_KEY);
    if (!raw) return 0;
    const list: GpsFix[] = JSON.parse(raw);
    if (!list.length) return 0;
    const remaining: GpsFix[] = [];
    let sent = 0;
    for (const fix of list) {
      try {
        await api.post("/driver/location", fix);
        sent++;
      } catch {
        remaining.push(fix);
      }
    }
    await SecureStore.setItemAsync(QUEUE_KEY, JSON.stringify(remaining));
    return sent;
  } catch {
    return 0;
  }
}

/**
 * Real device background GPS task registered with Expo Task Manager.
 * Runs ONLY with explicit driver consent and OS location permissions.
 * Never fabricates or simulates GPS coordinates.
 */
TaskManager.defineTask(JALGO_BG_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn("JalGo GPS Task Error:", error.message);
    return;
  }
  const locations = (data as { locations?: Location.LocationObject[] })?.locations;
  const latest = locations?.[locations.length - 1];
  if (!latest) return;

  const activeOrderId = await SecureStore.getItemAsync("jalgo_active_order_id");
  const fix: GpsFix = {
    latitude: latest.coords.latitude,
    longitude: latest.coords.longitude,
    accuracy_meters: latest.coords.accuracy ?? null,
    speed_mps: latest.coords.speed ?? null,
    heading: latest.coords.heading ?? null,
    order_id: activeOrderId || null,
    source: "EXPO_BACKGROUND_GPS",
    recorded_at: new Date(latest.timestamp).toISOString(),
  };

  try {
    await flushPendingGpsFixes();
    await api.post("/driver/location", fix);
  } catch {
    // Network recovery: buffer real fix until connectivity returns
    await enqueueFix(fix);
  }
});

export async function startTracking(activeOrderId?: string): Promise<{ mode: "BACKGROUND" | "FOREGROUND"; latest: Location.LocationObject }> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") {
    throw new Error("Foreground location permission is required to share real GPS.");
  }

  let bgGranted = false;
  try {
    const bg = await Location.requestBackgroundPermissionsAsync();
    bgGranted = bg.status === "granted";
  } catch {
    bgGranted = false;
  }

  if (activeOrderId) {
    await SecureStore.setItemAsync("jalgo_active_order_id", activeOrderId);
  }

  // Register explicit consent with backend
  await api.post("/driver/location/sharing", { enabled: true, consent_confirmed: true });

  const latest = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  await api.post("/driver/location", {
    latitude: latest.coords.latitude,
    longitude: latest.coords.longitude,
    accuracy_meters: latest.coords.accuracy ?? null,
    speed_mps: latest.coords.speed ?? null,
    heading: latest.coords.heading ?? null,
    order_id: activeOrderId || null,
    source: "EXPO_DEVICE_GPS",
  });

  if (bgGranted) {
    const already = await Location.hasStartedLocationUpdatesAsync(JALGO_BG_LOCATION_TASK);
    if (!already) {
      await Location.startLocationUpdatesAsync(JALGO_BG_LOCATION_TASK, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 8000, // battery-efficient 8s interval
        distanceInterval: 15, // distance throttling 15m
        foregroundService: {
          notificationTitle: "JalGo Partner — Live GPS Active",
          notificationBody: "Sharing your real location for active water deliveries.",
          notificationColor: "#1677FF",
        },
        pausesUpdatesAutomatically: false,
      });
    }
    return { mode: "BACKGROUND", latest };
  }

  return { mode: "FOREGROUND", latest };
}

export async function stopTracking(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(JALGO_BG_LOCATION_TASK);
    if (running) {
      await Location.stopLocationUpdatesAsync(JALGO_BG_LOCATION_TASK);
    }
  } catch {
    // ignore if task was not started
  }
  await SecureStore.deleteItemAsync("jalgo_active_order_id");
  await api.post("/driver/location/sharing", { enabled: false, consent_confirmed: false });
}

export async function isBackgroundTrackingRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(JALGO_BG_LOCATION_TASK);
  } catch {
    return false;
  }
}
