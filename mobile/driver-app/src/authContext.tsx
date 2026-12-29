import React, { createContext, useContext, useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

export interface AuthUser {
  id: string;
  full_name: string;
  email?: string | null;
  phone: string;
  account_status: string;
  driver_id?: string | null;
  primary_role: string;
  roles: string[];
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  registerDriver: (payload: Record<string, unknown>) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx | null>(null);

async function registerPushToken() {
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return;
    const tokenResp = await Notifications.getDevicePushTokenAsync();
    if (tokenResp?.data) {
      await api.post("/auth/device-tokens", {
        token: String(tokenResp.data),
        platform: Platform.OS,
      });
    }
  } catch {
    // Push token registration requires real device + FCM google-services.json
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const token = await SecureStore.getItemAsync("jalgo_access_token");
        if (!token) return;
        const cachedRaw = await SecureStore.getItemAsync("jalgo_user");
        if (cachedRaw) {
          try {
            setUser(JSON.parse(cachedRaw));
          } catch {
            // ignore corrupted cache
          }
        }
        const { data } = await api.get("/auth/me");
        setUser(data);
        await SecureStore.setItemAsync("jalgo_user", JSON.stringify(data));
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          await SecureStore.deleteItemAsync("jalgo_access_token");
          await SecureStore.deleteItemAsync("jalgo_refresh_token");
          await SecureStore.deleteItemAsync("jalgo_user");
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const persist = async (data: { access_token: string; refresh_token: string; user: AuthUser }) => {
    await SecureStore.setItemAsync("jalgo_access_token", data.access_token);
    await SecureStore.setItemAsync("jalgo_refresh_token", data.refresh_token);
    await SecureStore.setItemAsync("jalgo_user", JSON.stringify(data.user));
    setUser(data.user);
    registerPushToken();
  };

  const login = async (identifier: string, password: string) => {
    const { data } = await api.post("/auth/login", { identifier, password });
    await persist(data);
    return data.user;
  };

  const registerDriver = async (payload: Record<string, unknown>) => {
    const { data } = await api.post("/auth/register/driver", payload);
    await persist(data);
    return data.user;
  };

  const logout = async () => {
    try {
      const rt = await SecureStore.getItemAsync("jalgo_refresh_token");
      if (rt) await api.post("/auth/logout", { refresh_token: rt });
    } catch {
      // ignore
    }
    await SecureStore.deleteItemAsync("jalgo_access_token");
    await SecureStore.deleteItemAsync("jalgo_refresh_token");
    await SecureStore.deleteItemAsync("jalgo_user");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, registerDriver, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
