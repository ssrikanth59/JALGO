import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";

const extraUrl = (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl;
export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL || extraUrl || "http://192.168.31.74:8000/api/v1";

export const api = axios.create({
  baseURL: DEFAULT_API_URL,
  timeout: 25000,
  headers: { "Content-Type": "application/json" },
});

export async function getStoredApiUrl(): Promise<string> {
  const custom = await SecureStore.getItemAsync("jalgo_api_base_url");
  return custom || DEFAULT_API_URL;
}

export async function setStoredApiUrl(url: string) {
  const clean = url.trim().replace(/\/$/, "");
  await SecureStore.setItemAsync("jalgo_api_base_url", clean);
  api.defaults.baseURL = clean;
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const customUrl = await SecureStore.getItemAsync("jalgo_api_base_url");
  if (customUrl) {
    config.baseURL = customUrl;
  }
  const token = await SecureStore.getItemAsync("jalgo_access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean; _netRetry?: boolean }) | undefined;

    // Auto-retry once on transient network/timeout error for safe idempotent GET requests
    if (
      !error.response &&
      original &&
      !original._netRetry &&
      (original.method || "get").toLowerCase() === "get"
    ) {
      original._netRetry = true;
      await new Promise((res) => setTimeout(res, 1200));
      return api(original);
    }

    if (error.response?.status === 401 && original && !original._retry) {
      const rt = await SecureStore.getItemAsync("jalgo_refresh_token");
      if (rt) {
        original._retry = true;
        try {
          if (!refreshPromise) {
            const baseUrl = await getStoredApiUrl();
            refreshPromise = axios
              .post(`${baseUrl}/auth/refresh`, { refresh_token: rt })
              .then(async (res) => {
                await SecureStore.setItemAsync("jalgo_access_token", res.data.access_token);
                await SecureStore.setItemAsync("jalgo_refresh_token", res.data.refresh_token);
                return res.data.access_token as string;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const newToken = await refreshPromise;
          original.headers.Authorization = `Bearer ${newToken}`;
          return api(original);
        } catch {
          await SecureStore.deleteItemAsync("jalgo_access_token");
          await SecureStore.deleteItemAsync("jalgo_refresh_token");
          await SecureStore.deleteItemAsync("jalgo_user");
        }
      }
    }
    return Promise.reject(error);
  }
);

export function getApiError(err: unknown, fallback = "Network or server error"): string {
  const ax = err as AxiosError<{ detail?: string }>;
  if (ax?.response?.data?.detail) return ax.response.data.detail;
  if (ax?.message === "Network Error" || ax?.code === "ECONNABORTED") {
    const url = ax.config?.baseURL || api.defaults.baseURL || DEFAULT_API_URL;
    return `Cannot reach the JalGo server (${url}). Check your internet connection or try again in a moment.`;
  }
  return ax?.message || fallback;
}
