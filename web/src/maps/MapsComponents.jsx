import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  MapPin,
  Navigation,
  Search,
} from "lucide-react";
import api, { getApiError } from "../services/api";
import { Button, StatusBadge, formatDateTime } from "../components/ui";

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";

let mapsLoaderPromise = null;
function loadGoogleMapsScript() {
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error("VITE_GOOGLE_MAPS_API_KEY not configured"));
  if (!mapsLoaderPromise) {
    mapsLoaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places`;
      script.async = true;
      script.onload = () => resolve(window.google.maps);
      script.onerror = () => reject(new Error("Failed to load Google Maps JS API"));
      document.head.appendChild(script);
    });
  }
  return mapsLoaderPromise;
}

export function CurrentLocationButton({ onLocation, label = "Use Current GPS", className = "" }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const handleClick = () => {
    setErr("");
    if (!navigator.geolocation) {
      setErr("Device geolocation is not supported by this browser.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_meters: pos.coords.accuracy,
          speed_mps: pos.coords.speed,
          heading: pos.coords.heading,
        };
        let address = null;
        try {
          const { data } = await api.get("/maps/geocode", {
            params: { lat: coords.latitude, lng: coords.longitude },
          });
          address = data?.results?.[0] || null;
        } catch {
          // Google Geocoding key may not be configured yet; still pass real device GPS coordinates!
        }
        onLocation?.(coords, address);
        setBusy(false);
      },
      (geoErr) => {
        setErr(geoErr.message || "Unable to fetch real device GPS location.");
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  return (
    <div className={className}>
      <Button type="button" variant="secondary" size="sm" onClick={handleClick} disabled={busy}>
        <Crosshair className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
        {busy ? "Detecting GPS..." : label}
      </Button>
      {err && <p className="text-[11px] text-rose-600 mt-1">{err}</p>}
    </div>
  );
}

export function AddressAutocomplete({ onSelect, placeholder = "Search address via Google Places..." }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const searchPlaces = async (q) => {
    setQuery(q);
    setError("");
    if (q.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.get("/maps/autocomplete", { params: { q } });
      setSuggestions(data.suggestions || []);
    } catch (err) {
      setSuggestions([]);
      setError(getApiError(err, "Google Places API is not configured yet."));
    } finally {
      setLoading(false);
    }
  };

  const handleChoose = async (s) => {
    const placeId = s.placePrediction?.placeId;
    const text = s.placePrediction?.text?.text || "";
    setSuggestions([]);
    setQuery(text);
    if (!placeId) return;
    try {
      const { data } = await api.get(`/maps/place/${placeId}`);
      const comps = data.addressComponents || [];
      const pick = (type) => comps.find((c) => c.types?.includes(type))?.longText || "";
      onSelect?.({
        full_address: data.formattedAddress || text,
        house_number: pick("street_number"),
        street: pick("route"),
        locality: pick("sublocality_level_1") || pick("locality"),
        city: pick("locality") || "Hyderabad",
        district: pick("administrative_area_level_3") || pick("administrative_area_level_2"),
        state: pick("administrative_area_level_1") || "Telangana",
        pin_code: pick("postal_code"),
        country: pick("country") || "India",
        latitude: data.location?.latitude ?? null,
        longitude: data.location?.longitude ?? null,
        google_place_id: data.id || placeId,
      });
    } catch (err) {
      setError(getApiError(err));
    }
  };

  return (
    <div className="relative space-y-1.5">
      <div className="relative">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => searchPlaces(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1677FF]/40"
        />
      </div>
      {loading && <p className="text-[11px] text-slate-400">Searching Google Places...</p>}
      {error && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
          <AlertTriangle className="h-3 w-3 shrink-0" /> {error}
        </p>
      )}
      {suggestions.length > 0 && (
        <ul className="absolute z-30 left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden max-h-60 overflow-y-auto">
          {suggestions.map((s, idx) => (
            <li key={idx}>
              <button
                type="button"
                onClick={() => handleChoose(s)}
                className="w-full text-left px-3 py-2.5 text-xs hover:bg-[#1677FF]/10 flex items-start gap-2 cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[#1677FF] mt-0.5 shrink-0" />
                <span>{s.placePrediction?.text?.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LocationPicker({ value, onChange }) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 bg-slate-50/70 dark:bg-slate-900/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#082E59] dark:text-sky-200 flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-[#1677FF]" /> Address & GPS Coordinates
        </span>
        <CurrentLocationButton
          onLocation={(coords, geo) => {
            onChange?.({
              ...value,
              latitude: coords.latitude,
              longitude: coords.longitude,
              ...(geo?.formatted_address ? { full_address: geo.formatted_address } : {}),
              ...(geo?.place_id ? { google_place_id: geo.place_id } : {}),
            });
          }}
        />
      </div>
      <AddressAutocomplete onSelect={(parsed) => onChange?.({ ...value, ...parsed })} />
      {value?.latitude != null && value?.longitude != null && (
        <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-lg">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Real coordinates captured: {Number(value.latitude).toFixed(5)}, {Number(value.longitude).toFixed(5)}
          </span>
          <a
            href={`https://www.google.com/maps?q=${value.latitude},${value.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            View <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
    </div>
  );
}

export function DriverLocationMarker({ driver }) {
  if (!driver) return null;
  const hasCoords = driver.latitude != null && driver.longitude != null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80 p-3 bg-white/80 dark:bg-slate-900/60">
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-9 w-9 rounded-xl bg-[#1677FF]/10 text-[#1677FF] flex items-center justify-center shrink-0">
          <Navigation className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#082E59] dark:text-white truncate">
            {driver.full_name || driver.name || "Driver"}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {hasCoords
              ? `${Number(driver.latitude).toFixed(5)}, ${Number(driver.longitude).toFixed(5)}`
              : "No GPS fix received yet"}
            {" · "}Last update: {formatDateTime(driver.last_location_at)}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {driver.availability_status && <StatusBadge value={driver.availability_status} />}
        {hasCoords && (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${driver.latitude},${driver.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-[#1677FF] hover:underline inline-flex items-center gap-1"
          >
            Map <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}

export function DeliveryRoute({ route }) {
  if (!route) return null;
  const km = route.distance_meters ? (route.distance_meters / 1000).toFixed(2) : null;
  const mins = route.duration_seconds ? Math.round(route.duration_seconds / 60) : null;
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs bg-[#1677FF]/10 text-[#082E59] dark:text-sky-200 px-3.5 py-2.5 rounded-xl">
      {km && (
        <span>
          <strong>Distance:</strong> {km} km
        </span>
      )}
      {mins != null && (
        <span>
          <strong>ETA:</strong> {mins} min
        </span>
      )}
      <span className="text-[11px] opacity-75">Source: Google Routes API</span>
    </div>
  );
}

export function LiveTrackingMap({ markers = [], center = { lat: 17.385, lng: 78.4867 }, height = "340px" }) {
  const mapRef = useRef(null);
  const instanceRef = useRef(null);
  const markersRef = useRef([]);
  const [mapsError, setMapsError] = useState("");

  useEffect(() => {
    if (!GOOGLE_MAPS_KEY || !mapRef.current) return;
    loadGoogleMapsScript()
      .then((gmaps) => {
        if (!instanceRef.current) {
          instanceRef.current = new gmaps.Map(mapRef.current, {
            center,
            zoom: 12,
            mapTypeControl: false,
            streetViewControl: false,
          });
        }
        markersRef.current.forEach((m) => m.setMap(null));
        markersRef.current = [];
        const bounds = new gmaps.LatLngBounds();
        let validCount = 0;
        markers.forEach((mk) => {
          if (mk.lat != null && mk.lng != null) {
            const pos = { lat: Number(mk.lat), lng: Number(mk.lng) };
            const marker = new gmaps.Marker({
              position: pos,
              map: instanceRef.current,
              title: mk.label || "Location",
            });
            markersRef.current.push(marker);
            bounds.extend(pos);
            validCount++;
          }
        });
        if (validCount > 1) {
          instanceRef.current.fitBounds(bounds);
        } else if (validCount === 1) {
          instanceRef.current.setCenter(bounds.getCenter());
          instanceRef.current.setZoom(14);
        }
      })
      .catch((e) => setMapsError(e.message));
  }, [JSON.stringify(markers)]);

  if (!GOOGLE_MAPS_KEY || mapsError) {
    return (
      <div className="rounded-2xl border border-dashed border-[#1677FF]/30 bg-sky-50/50 dark:bg-slate-900/50 p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex items-center justify-center shrink-0">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#082E59] dark:text-white">
              Google Maps JavaScript API Key Not Configured
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Set <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800">VITE_GOOGLE_MAPS_API_KEY</code> in{" "}
              <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800">.env</code> to render interactive live maps. Real GPS coordinates recorded in the database are still listed below without any simulated pins.
            </p>
          </div>
        </div>
        {markers.filter((m) => m.lat != null && m.lng != null).length > 0 ? (
          <div className="grid gap-2 pt-1">
            {markers
              .filter((m) => m.lat != null && m.lng != null)
              .map((m, i) => (
                <div key={i} className="flex items-center justify-between text-xs bg-white dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-700">
                  <span className="font-medium text-[#082E59] dark:text-white">{m.label}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500">
                      {Number(m.lat).toFixed(5)}, {Number(m.lng).toFixed(5)}
                    </span>
                    <a
                      href={`https://www.google.com/maps?q=${m.lat},${m.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#1677FF] font-semibold inline-flex items-center gap-1"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 italic">No real GPS coordinates available to display yet.</p>
        )}
      </div>
    );
  }

  return <div ref={mapRef} style={{ height }} className="w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700" />;
}

const ORDERED_STEPS = [
  "CONFIRMED",
  "ASSIGNED",
  "ACCEPTED",
  "REACHED_SHOP",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "REACHED_CUSTOMER",
  "DELIVERED",
];

export function DeliveryStatusTimeline({ status, history = [] }) {
  const currentIdx = ORDERED_STEPS.indexOf(status);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {ORDERED_STEPS.map((step, idx) => {
          const done = currentIdx >= idx && currentIdx !== -1;
          const active = status === step;
          return (
            <div
              key={step}
              className={`rounded-xl px-3 py-2 border text-xs transition ${
                active
                  ? "border-[#1677FF] bg-[#1677FF]/10 text-[#082E59] dark:text-sky-200 font-semibold"
                  : done
                  ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 dark:border-slate-700 text-slate-400"
              }`}
            >
              <span className="block text-[10px] opacity-70">Step {idx + 1}</span>
              <span>{step.replaceAll("_", " ")}</span>
            </div>
          );
        })}
      </div>
      {history.length > 0 && (
        <div className="border-t border-slate-200/70 dark:border-slate-700/70 pt-3 space-y-2">
          {history.map((h, i) => (
            <div key={i} className="flex items-start justify-between gap-2 text-xs">
              <div>
                <StatusBadge value={h.status || h.new_status} />
                {h.note && <span className="ml-2 text-slate-600 dark:text-slate-300">{h.note}</span>}
              </div>
              <span className="text-[11px] text-slate-400 shrink-0">{formatDateTime(h.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
