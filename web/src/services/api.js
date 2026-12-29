import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";
export const WS_BASE_URL = import.meta.env.VITE_WS_BASE_URL || "ws://localhost:8000/api/v1/ws";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("jalgo_access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshing = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      const rt = localStorage.getItem("jalgo_refresh_token");
      if (rt) {
        original._retry = true;
        try {
          if (!refreshing) {
            refreshing = axios
              .post(`${API_BASE_URL}/auth/refresh`, { refresh_token: rt })
              .then((res) => {
                localStorage.setItem("jalgo_access_token", res.data.access_token);
                localStorage.setItem("jalgo_refresh_token", res.data.refresh_token);
                return res.data.access_token;
              })
              .finally(() => {
                refreshing = null;
              });
          }
          const newToken = await refreshing;
          original.headers.Authorization = `Bearer ${newToken}`;
          return api(original);
        } catch {
          localStorage.removeItem("jalgo_access_token");
          localStorage.removeItem("jalgo_refresh_token");
          localStorage.removeItem("jalgo_user");
        }
      }
    }
    return Promise.reject(error);
  }
);

export function getApiError(err, fallback = "Something went wrong. Please try again.") {
  return err?.response?.data?.detail || err?.message || fallback;
}

export default api;
