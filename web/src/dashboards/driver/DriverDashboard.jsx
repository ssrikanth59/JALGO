import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Award,
  Building2,
  ClipboardList,
  ExternalLink,
  Headphones,
  LayoutDashboard,
  MapPin,
  Navigation,
  Power,
  Upload,
  User,
  Wallet,
} from "lucide-react";
import api, { API_BASE_URL, getApiError } from "../../services/api";
import { DashboardLayout } from "../../layouts/DashboardLayout";
import { LiveTrackingMap } from "../../maps/MapsComponents";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  StatCard,
  StatusBadge,
  Textarea,
  formatDateTime,
  formatINR,
} from "../../components/ui";

const NAV = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "profile", label: "My Profile", icon: User },
  { key: "availability", label: "Availability", icon: Power },
  { key: "shops", label: "Shop Connections", icon: Building2 },
  { key: "jobs", label: "Delivery Jobs", icon: ClipboardList },
  { key: "gps", label: "GPS & Navigation", icon: Navigation },
  { key: "earnings", label: "Earnings", icon: Wallet },
  { key: "performance", label: "Performance", icon: Award },
  { key: "support", label: "Support", icon: Headphones },
];

const NEXT_STATUS = {
  ACCEPTED: "REACHED_SHOP",
  REACHED_SHOP: "PICKED_UP",
  PICKED_UP: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "REACHED_CUSTOMER",
  REACHED_CUSTOMER: "DELIVERED",
};

export function DriverDashboard() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("overview");
  const [toast, setToast] = useState("");
  const [consent, setConsent] = useState(false);
  const [trackingActive, setTrackingActive] = useState(false);
  const [emptyCans, setEmptyCans] = useState(0);
  const [recipient, setRecipient] = useState("");
  const watchIdRef = useRef(null);
  const lastSentRef = useRef(0);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4500);
  };

  const { data: overview } = useQuery({
    queryKey: ["driver-overview"],
    queryFn: () => api.get("/driver/overview").then((r) => r.data),
  });
  const { data: profile } = useQuery({
    queryKey: ["driver-profile"],
    queryFn: () => api.get("/driver/profile").then((r) => r.data),
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["my-docs"],
    queryFn: () => api.get("/documents/mine").then((r) => r.data),
    enabled: tab === "profile",
  });
  const { data: connections = [] } = useQuery({
    queryKey: ["driver-connections"],
    queryFn: () => api.get("/driver/connections").then((r) => r.data),
    enabled: tab === "shops",
  });
  const { data: shops = [] } = useQuery({
    queryKey: ["driver-discover-shops"],
    queryFn: () => api.get("/driver/shops/discover").then((r) => r.data),
    enabled: tab === "shops",
  });
  const { data: jobs = { assigned: [], available: [] } } = useQuery({
    queryKey: ["driver-jobs"],
    queryFn: () => api.get("/driver/jobs").then((r) => r.data),
    refetchInterval: 15000,
  });
  const { data: earnings } = useQuery({
    queryKey: ["driver-earnings"],
    queryFn: () => api.get("/driver/earnings").then((r) => r.data),
    enabled: tab === "earnings",
  });
  const { data: perf } = useQuery({
    queryKey: ["driver-performance"],
    queryFn: () => api.get("/driver/performance").then((r) => r.data),
    enabled: tab === "performance",
  });
  const { data: myTickets = [] } = useQuery({
    queryKey: ["my-tickets"],
    queryFn: () => api.get("/notifications/complaints/mine").then((r) => r.data),
    enabled: tab === "support",
  });

  const [complaint, setComplaint] = useState({ category: "OTHER", subject: "", description: "" });

  // Clean up real GPS watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const startGpsSharing = async () => {
    if (!consent) {
      notify("Please confirm GPS location sharing consent first.");
      return;
    }
    if (!navigator.geolocation) {
      notify("Browser Geolocation API is not available on this device.");
      return;
    }
    try {
      await api.post("/driver/location/sharing", { enabled: true, consent_confirmed: true });
      setTrackingActive(true);
      const activeOrderId = jobs.assigned?.[0]?.order_id || null;
      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          const now = Date.now();
          if (now - lastSentRef.current < 5000) return; // 5s moving interval throttle
          lastSentRef.current = now;
          try {
            await api.post("/driver/location", {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy_meters: pos.coords.accuracy,
              speed_mps: pos.coords.speed,
              heading: pos.coords.heading,
              order_id: activeOrderId,
              source: "DEVICE_GPS",
            });
            qc.invalidateQueries({ queryKey: ["driver-profile"] });
            qc.invalidateQueries({ queryKey: ["driver-overview"] });
          } catch (err) {
            notify(getApiError(err));
          }
        },
        (err) => notify(`GPS error: ${err.message}`),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
      notify("Real device GPS sharing started (foreground browser session).");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const stopGpsSharing = async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    await api.post("/driver/location/sharing", { enabled: false, consent_confirmed: false });
    setTrackingActive(false);
    qc.invalidateQueries({ queryKey: ["driver-overview"] });
    notify("GPS sharing paused.");
  };

  const setAvailability = async (status, action) => {
    try {
      await api.post("/driver/availability", { availability_status: status, action });
      qc.invalidateQueries({ queryKey: ["driver-overview"] });
      qc.invalidateQueries({ queryKey: ["driver-profile"] });
      notify(`Availability updated to ${status}.`);
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const handleDocUpload = async (e, docType) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("document_type", docType);
    fd.append("owner_type", "DRIVER");
    fd.append("file", file);
    try {
      await api.post("/documents/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      qc.invalidateQueries({ queryKey: ["my-docs"] });
      notify("Document uploaded.");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const m = overview?.metrics || {};
  const driverMarkers =
    profile?.current_lat != null && profile?.current_lng != null
      ? [{ lat: profile.current_lat, lng: profile.current_lng, label: "Your Real Device GPS Location" }]
      : [];

  return (
    <DashboardLayout
      portalName="JalGo Partner"
      portalBadge={overview?.approval_status || "DRIVER"}
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {toast && <div className="rounded-xl bg-[#082E59] text-white text-xs font-medium px-4 py-3 shadow-lg">{toast}</div>}

      {overview?.approval_status && overview.approval_status !== "APPROVED" && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-amber-900 dark:text-amber-200">Verification Status: {overview.approval_status}</p>
            <p className="text-amber-800 dark:text-amber-300 mt-0.5">
              Upload your ID, Driving Licence, and RC in My Profile. You can go online and accept deliveries once approved by Super Admin.
            </p>
          </div>
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Today's Deliveries" value={m.todays_deliveries ?? 0} icon={ClipboardList} accent="blue" onClick={() => setTab("jobs")} />
            <StatCard label="Assigned Jobs" value={m.assigned_jobs ?? 0} icon={Navigation} accent="navy" onClick={() => setTab("jobs")} />
            <StatCard label="Available Jobs" value={m.available_jobs ?? 0} icon={MapPin} accent="amber" onClick={() => setTab("jobs")} />
            <StatCard label="Completed Jobs" value={m.completed_jobs ?? 0} icon={Award} accent="emerald" onClick={() => setTab("performance")} />
            <StatCard label="Daily Earnings" value={formatINR(m.daily_earnings)} icon={Wallet} accent="emerald" onClick={() => setTab("earnings")} />
            <StatCard label="Weekly Earnings" value={formatINR(m.weekly_earnings)} icon={Wallet} accent="blue" onClick={() => setTab("earnings")} />
            <StatCard label="Monthly Earnings" value={formatINR(m.monthly_earnings)} icon={Wallet} accent="navy" onClick={() => setTab("earnings")} />
            <StatCard label="Failed Deliveries" value={m.failed_deliveries ?? 0} icon={AlertTriangle} accent="rose" onClick={() => setTab("performance")} />
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">Current Duty Status</p>
              <div className="flex items-center gap-2 mt-1">
                <StatusBadge value={overview?.availability_status || "OFFLINE"} />
                <span className="text-xs text-slate-500">
                  GPS: {overview?.is_sharing_location ? "Active" : "Paused"} · Last: {formatDateTime(overview?.last_location_at)}
                </span>
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="success" onClick={() => setAvailability("AVAILABLE", "START_SHIFT")}>Start Shift / Go Online</Button>
              <Button size="sm" variant="secondary" onClick={() => setAvailability("OFFLINE", "END_SHIFT")}>End Shift</Button>
            </div>
          </Card>
        </div>
      )}

      {tab === "profile" && profile && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Personal & Vehicle Details</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><p className="text-slate-400">Name</p><p className="font-semibold">{profile.full_name}</p></div>
              <div><p className="text-slate-400">Mobile</p><p className="font-semibold">{profile.mobile_number}</p></div>
              <div><p className="text-slate-400">City</p><p className="font-semibold">{profile.city}</p></div>
              <div><p className="text-slate-400">Licence #</p><p className="font-semibold">{profile.license_number || "Not provided"}</p></div>
              {profile.vehicles?.[0] && (
                <div className="sm:col-span-2">
                  <p className="text-slate-400">Primary Vehicle</p>
                  <p className="font-semibold">{profile.vehicles[0].vehicle_type} · {profile.vehicles[0].registration_number} (Capacity: {profile.vehicles[0].capacity_cans} cans)</p>
                </div>
              )}
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Verification Documents</h3>
            <div className="grid sm:grid-cols-2 gap-2">
              {["IDENTITY_PROOF", "DRIVING_LICENCE", "VEHICLE_RC"].map((dt) => (
                <label key={dt} className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#1677FF]/40 px-3 py-2.5 text-xs font-semibold text-[#1677FF] cursor-pointer hover:bg-[#1677FF]/5">
                  <Upload className="h-3.5 w-3.5" /> {dt.replaceAll("_", " ")}
                  <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => handleDocUpload(e, dt)} />
                </label>
              ))}
            </div>
            <div className="space-y-2 pt-2">
              {docs.length === 0 ? <p className="text-xs text-slate-400">No documents uploaded yet.</p> : docs.map((d) => (
                <div key={d.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                  <span className="truncate font-medium">{d.document_type}: {d.file_name}</span>
                  <StatusBadge value={d.verification_status} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "availability" && (
        <Card className="space-y-4">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Control Availability & Shifts</h3>
          <div className="flex flex-wrap gap-2">
            {["ONLINE", "AVAILABLE", "BUSY", "ON_BREAK", "ON_LEAVE", "OFFLINE"].map((st) => (
              <Button
                key={st}
                size="sm"
                variant={overview?.availability_status === st ? "primary" : "secondary"}
                onClick={() => setAvailability(st, st === "OFFLINE" ? "END_SHIFT" : undefined)}
              >
                {st.replaceAll("_", " ")}
              </Button>
            ))}
          </div>
          <div className="flex gap-2 pt-2">
            <Button variant="success" onClick={() => setAvailability("AVAILABLE", "START_SHIFT")}>Start Shift</Button>
            <Button variant="danger" onClick={() => setAvailability("OFFLINE", "END_SHIFT")}>End Shift</Button>
          </div>
        </Card>
      )}

      {tab === "shops" && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">My Shop Connections</h3>
            {connections.length === 0 ? (
              <EmptyState icon={Building2} title="No shop connections yet" description="Discover approved water shops below and request a connection." />
            ) : (
              connections.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs">
                  <div>
                    <p className="font-bold text-[#082E59] dark:text-white">{c.shop_name}</p>
                    <p className="text-slate-500">{c.shop_address} · {c.shop_phone}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={c.status} />
                    {c.status === "PENDING_DRIVER" && (
                      <>
                        <Button size="sm" variant="success" onClick={async () => { await api.post(`/driver/connections/${c.id}/accept`); qc.invalidateQueries({ queryKey: ["driver-connections"] }); }}>Accept</Button>
                        <Button size="sm" variant="danger" onClick={async () => { await api.post(`/driver/connections/${c.id}/reject`); qc.invalidateQueries({ queryKey: ["driver-connections"] }); }}>Reject</Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Discover Approved Shops</h3>
            {shops.length === 0 ? (
              <EmptyState title="No approved shops available yet" description="Approved water plants appear here for connection." />
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {shops.map((s) => (
                  <div key={s.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                    <p className="font-bold text-sm text-[#082E59] dark:text-white">{s.shop_name}</p>
                    <p className="text-slate-500">{s.full_address}, {s.city}</p>
                    {s.connection_status ? (
                      <StatusBadge value={s.connection_status} />
                    ) : (
                      <Button
                        size="sm"
                        onClick={async () => {
                          try {
                            await api.post("/driver/connections/request", { shop_id: s.id });
                            qc.invalidateQueries({ queryKey: ["driver-discover-shops"] });
                            qc.invalidateQueries({ queryKey: ["driver-connections"] });
                            notify("Connection request sent to shop.");
                          } catch (err) {
                            notify(getApiError(err));
                          }
                        }}
                      >
                        Request Connection
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "jobs" && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Assigned Delivery Jobs</h3>
            {jobs.assigned.length === 0 ? (
              <EmptyState icon={ClipboardList} title="No assigned jobs" description="Assigned deliveries from your connected shops will appear here." />
            ) : (
              jobs.assigned.map((j) => {
                const nextStatus = NEXT_STATUS[j.assignment_status];
                return (
                  <div key={j.order_id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#082E59] dark:text-white">{j.order_number}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-emerald-600">Est. Earning: {formatINR(j.estimated_earning)}</span>
                        <StatusBadge value={j.assignment_status} />
                      </div>
                    </div>
                    <p><strong>Pickup:</strong> {j.pickup?.shop_name} — {j.pickup?.address}</p>
                    <p><strong>Drop:</strong> {j.destination?.full_address} ({j.total_cans_qty} cans)</p>
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      {j.assignment_status === "ASSIGNED" && (
                        <Button size="sm" variant="success" onClick={async () => { await api.post(`/driver/jobs/${j.order_id}/accept`); qc.invalidateQueries({ queryKey: ["driver-jobs"] }); notify("Job accepted!"); }}>
                          Accept Job
                        </Button>
                      )}
                      {nextStatus && nextStatus !== "DELIVERED" && (
                        <Button size="sm" onClick={async () => {
                          try {
                            await api.post(`/driver/jobs/${j.order_id}/status`, { new_status: nextStatus });
                            qc.invalidateQueries({ queryKey: ["driver-jobs"] });
                            notify(`Status updated to ${nextStatus}`);
                          } catch (err) {
                            notify(getApiError(err));
                          }
                        }}>
                          Mark {nextStatus.replaceAll("_", " ")}
                        </Button>
                      )}
                      {nextStatus === "DELIVERED" && (
                        <div className="flex flex-wrap items-center gap-2 w-full pt-2 border-t border-slate-200 dark:border-slate-700">
                          <Input placeholder="Recipient Name" value={recipient} onChange={(e) => setRecipient(e.target.value)} />
                          <Input type="number" min="0" placeholder="Empty cans returned" value={emptyCans} onChange={(e) => setEmptyCans(e.target.value)} />
                          <Button size="sm" variant="success" onClick={async () => {
                            try {
                              await api.post(`/driver/jobs/${j.order_id}/status`, {
                                new_status: "DELIVERED",
                                recipient_name: recipient || undefined,
                                empty_cans_returned: Number(emptyCans || 0),
                              });
                              qc.invalidateQueries({ queryKey: ["driver-jobs"] });
                              qc.invalidateQueries({ queryKey: ["driver-earnings"] });
                              qc.invalidateQueries({ queryKey: ["driver-overview"] });
                              notify("Delivery completed and earnings recorded!");
                            } catch (err) {
                              notify(getApiError(err));
                            }
                          }}>
                            Complete Delivery
                          </Button>
                        </div>
                      )}
                      {j.destination?.latitude != null && j.destination?.longitude != null && (
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${j.destination.latitude},${j.destination.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#1677FF] font-semibold inline-flex items-center gap-1 px-2"
                        >
                          Navigate <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Available Job Offers</h3>
            {jobs.available.length === 0 ? (
              <EmptyState title="No open job offers" description="Job offers sent by your connected shops appear here." />
            ) : (
              jobs.available.map((j) => (
                <div key={j.order_id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs">
                  <div>
                    <p className="font-bold text-[#082E59] dark:text-white">{j.order_number} · {j.total_cans_qty} cans</p>
                    <p className="text-slate-500">{j.pickup?.shop_name} → {j.destination?.full_address}</p>
                  </div>
                  <Button size="sm" variant="success" onClick={async () => {
                    try {
                      await api.post(`/driver/jobs/${j.order_id}/accept`);
                      qc.invalidateQueries({ queryKey: ["driver-jobs"] });
                      notify("Job accepted and locked!");
                    } catch (err) {
                      notify(getApiError(err));
                    }
                  }}>
                    Accept ({formatINR(j.estimated_earning)})
                  </Button>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === "gps" && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Real Device GPS Sharing</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Browser GPS sharing works while this tab is open. For reliable background tracking when the screen is off, use the native JalGo Partner Expo mobile app.
            </p>
            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              I explicitly consent to share my real device GPS coordinates with authorized shops, customers, and JalGo Control while on active duty.
            </label>
            <div className="flex flex-wrap gap-2">
              {!trackingActive ? (
                <Button variant="success" onClick={startGpsSharing}><Navigation className="h-4 w-4" /> Start GPS Sharing</Button>
              ) : (
                <Button variant="danger" onClick={stopGpsSharing}>Pause GPS Sharing</Button>
              )}
            </div>
            {profile?.last_location_at && (
              <p className="text-xs text-slate-500">
                Last recorded GPS: {profile.current_lat?.toFixed(5)}, {profile.current_lng?.toFixed(5)} · {formatDateTime(profile.last_location_at)}
              </p>
            )}
          </Card>
          <LiveTrackingMap markers={driverMarkers} />
          <Card className="space-y-2 text-xs">
            <h4 className="font-bold text-[#082E59] dark:text-white">Connect JalGo Partner Android APK</h4>
            <p className="text-slate-600 dark:text-slate-400">
              Open the mobile app → tap <strong>Configure Backend API URL</strong> on the login screen → enter:
            </p>
            <code className="block px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 font-mono text-[11px]">{API_BASE_URL}</code>
            <p className="text-[11px] text-slate-500">Use <code>http://10.0.2.2:8000/api/v1</code> on an Android Emulator or your PC LAN IP on a real phone.</p>
          </Card>
        </div>
      )}

      {tab === "earnings" && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <StatCard label="Pending Earnings" value={formatINR(earnings?.summary?.pending_earnings)} icon={Wallet} accent="amber" />
            <StatCard label="Approved Earnings" value={formatINR(earnings?.summary?.approved_earnings)} icon={Wallet} accent="blue" />
            <StatCard label="Paid Earnings" value={formatINR(earnings?.summary?.paid_earnings)} icon={Wallet} accent="emerald" />
          </div>
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Per-Order Earnings Ledger</h3>
            {(earnings?.items || []).length === 0 ? (
              <EmptyState title="No earnings recorded yet" description="Earnings calculate automatically upon completed deliveries." />
            ) : (
              earnings.items.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                  <div>
                    <p className="font-bold text-[#082E59] dark:text-white">{e.order_number}</p>
                    <p className="text-slate-500">Base {formatINR(e.base_amount)} + Per Can {formatINR(e.per_can_amount)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-emerald-600">{formatINR(e.total_earning)}</span>
                    <StatusBadge value={e.status} />
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === "performance" && perf && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Completed Deliveries" value={perf.completed_deliveries} icon={Award} accent="emerald" />
          <StatCard label="Failed Deliveries" value={perf.failed_deliveries} icon={AlertTriangle} accent="rose" />
          <StatCard label="Success Rate" value={`${perf.success_rate}%`} icon={Award} accent="blue" />
          <StatCard label="Attendance Shifts" value={perf.attendance_shifts} icon={ClipboardList} accent="navy" />
        </div>
      )}

      {tab === "support" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Submit Support Request / Complaint</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.post("/notifications/complaints", complaint);
                  setComplaint({ category: "OTHER", subject: "", description: "" });
                  qc.invalidateQueries({ queryKey: ["my-tickets"] });
                  notify("Complaint submitted to JalGo Support.");
                } catch (err) {
                  notify(getApiError(err));
                }
              }}
              className="space-y-3"
            >
              <Select label="Category" value={complaint.category} onChange={(e) => setComplaint((p) => ({ ...p, category: e.target.value }))}>
                <option value="PAYMENT">Incorrect Payment</option>
                <option value="VEHICLE">Vehicle Problem</option>
                <option value="DELIVERY">Delivery Issue</option>
                <option value="OTHER">Other</option>
              </Select>
              <Input label="Subject" value={complaint.subject} onChange={(e) => setComplaint((p) => ({ ...p, subject: e.target.value }))} required />
              <Textarea label="Description" value={complaint.description} onChange={(e) => setComplaint((p) => ({ ...p, description: e.target.value }))} required />
              <Button type="submit" className="w-full">Submit Request</Button>
            </form>
          </Card>
          <Card className="lg:col-span-7 space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">My Support Tickets</h3>
            {myTickets.length === 0 ? (
              <EmptyState icon={Headphones} title="No tickets yet" description="Requests you send to JalGo Admin and their replies appear here." />
            ) : (
              <div className="space-y-2.5 text-xs">
                {myTickets.map((t) => (
                  <div key={t.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#082E59] dark:text-white">{t.subject}</span>
                      <StatusBadge value={t.status} />
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{t.description}</p>
                    {t.resolution_notes && (
                      <p className="text-emerald-700 dark:text-emerald-300 pt-1"><strong>Admin Reply:</strong> {t.resolution_notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </DashboardLayout>
  );
}
