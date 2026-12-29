import { useEffect } from "react";
import { WS_BASE_URL } from "../services/api";

export function useRealtime(channelPath, onEvent, enabled = true) {
  useEffect(() => {
    if (!enabled || !channelPath) return;
    const token = localStorage.getItem("jalgo_access_token");
    const sep = channelPath.includes("?") ? "&" : "?";
    const url = token && !channelPath.startsWith("/track/")
      ? `${WS_BASE_URL}${channelPath}${sep}token=${encodeURIComponent(token)}`
      : `${WS_BASE_URL}${channelPath}`;

    let ws;
    let closedByUser = false;
    let timer;

    const connect = () => {
      try {
        ws = new WebSocket(url);
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            onEvent?.(parsed);
          } catch {
            // ignore non-JSON frames
          }
        };
        ws.onclose = () => {
          if (!closedByUser) {
            timer = setTimeout(connect, 5000);
          }
        };
      } catch {
        // ignore connection errors when backend is offline
      }
    };
    connect();
    return () => {
      closedByUser = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [channelPath, enabled]);
}
