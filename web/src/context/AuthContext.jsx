import React, { createContext, useContext, useEffect, useState } from "react";
import api from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("jalgo_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const persistSession = (data) => {
    localStorage.setItem("jalgo_access_token", data.access_token);
    localStorage.setItem("jalgo_refresh_token", data.refresh_token);
    localStorage.setItem("jalgo_user", JSON.stringify(data.user));
    setUser(data.user);
  };

  useEffect(() => {
    const token = localStorage.getItem("jalgo_access_token");
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get("/auth/me")
      .then((res) => {
        setUser(res.data);
        localStorage.setItem("jalgo_user", JSON.stringify(res.data));
      })
      .catch(() => {
        localStorage.removeItem("jalgo_access_token");
        localStorage.removeItem("jalgo_refresh_token");
        localStorage.removeItem("jalgo_user");
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (identifier, password) => {
    const { data } = await api.post("/auth/login", { identifier, password });
    persistSession(data);
    return data.user;
  };

  const registerShop = async (payload) => {
    const { data } = await api.post("/auth/register/shop", payload);
    persistSession(data);
    return data.user;
  };

  const registerDriver = async (payload) => {
    const { data } = await api.post("/auth/register/driver", payload);
    persistSession(data);
    return data.user;
  };

  const logout = async () => {
    const rt = localStorage.getItem("jalgo_refresh_token");
    if (rt) {
      try {
        await api.post("/auth/logout", { refresh_token: rt });
      } catch {
        // ignore network error on logout
      }
    }
    localStorage.removeItem("jalgo_access_token");
    localStorage.removeItem("jalgo_refresh_token");
    localStorage.removeItem("jalgo_user");
    setUser(null);
  };

  const dashboardRouteForUser = (u = user) => {
    if (!u) return "/login";
    const roles = u.roles || [];
    if (roles.some((r) => r.includes("ADMIN"))) return "/admin";
    if (roles.some((r) => r.startsWith("SHOP_")) || u.shop_id) return "/shop";
    if (roles.includes("DELIVERY_PARTNER") || u.driver_id) return "/driver";
    return "/";
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, registerShop, registerDriver, logout, dashboardRouteForUser, setUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
