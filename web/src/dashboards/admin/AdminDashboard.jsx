import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Building2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  LayoutDashboard,
  Link2,
  Settings,
  ShieldCheck,
  Smartphone,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import api, { API_BASE_URL, getApiError } from "../../services/api";
import { useRealtime } from "../../hooks/useRealtime";
import { DashboardLayout } from "../../layouts/DashboardLayout";
import { DriverLocationMarker, LiveTrackingMap } from "../../maps/MapsComponents";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  StatCard,
  StatusBadge,
  formatDateTime,
  formatINR,
} from "../../components/ui";

const NAV = [
  { key: "overview", label: "Platform Overview", icon: LayoutDashboard },
  { key: "shops", label: "Shop Control", icon: Building2 },
  { key: "drivers", label: "Driver Control", icon: Truck },
  { key: "connections", label: "Connections", icon: Link2 },
  { key: "orders", label: "Order Control", icon: ClipboardList },
  { key: "live", label: "Live Operations", icon: Activity },
  { key: "finance", label: "Financial Control", icon: Wallet },
  { key: "config", label: "Dynamic Config", icon: Settings },
  { key: "staff", label: "Admin Staff", icon: Users },
  { key: "complaints", label: "Support Tickets", icon: Headphones },
  { key: "reports", label: "Reports", icon: FileText },
  { key: "audit", label: "Audit Logs", icon: ShieldCheck },
];

export function AdminDashboard() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("overview");
  const [toast, setToast] = useState("");

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  };

  useRealtime("/admin/live", () => {
    qc.invalidateQueries({ queryKey: ["admin-overview"] });
    qc.invalidateQueries({ queryKey: ["admin-live"] });
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
  });

  const { data: overview } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => api.get("/admin/overview").then((r) => r.data),
  });
  const { data: shops = [] } = useQuery({
    queryKey: ["admin-shops"],
    queryFn: () => api.get("/admin/shops").then((r) => r.data),
    enabled: ["shops", "connections"].includes(tab),
  });
  const { data: drivers = [] } = useQuery({
    queryKey: ["admin-drivers"],
    queryFn: () => api.get("/admin/drivers").then((r) => r.data),
    enabled: ["drivers", "connections", "orders"].includes(tab),
  });
  const { data: connections = [] } = useQuery({
    queryKey: ["admin-connections"],
    queryFn: () => api.get("/admin/connections").then((r) => r.data),
    enabled: tab === "connections",
  });
  const { data: orders = [] } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => api.get("/admin/orders").then((r) => r.data),
    enabled: tab === "orders",
  });
  const { data: live } = useQuery({
    queryKey: ["admin-live"],
    queryFn: () => api.get("/admin/live").then((r) => r.data),
    enabled: tab === "live",
    refetchInterval: 10000,
  });
  const { data: commissions = [] } = useQuery({
    queryKey: ["admin-commissions"],
    queryFn: () => api.get("/admin/finance/commissions").then((r) => r.data),
    enabled: tab === "finance",
  });
  const { data: payments = [] } = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () => api.get("/admin/finance/payments").then((r) => r.data),
    enabled: tab === "finance",
  });
  const { data: configData } = useQuery({
    queryKey: ["admin-config"],
    queryFn: () => api.get("/admin/config/settings").then((r) => r.data),
    enabled: tab === "config",
  });
  const { data: staff = [] } = useQuery({
    queryKey: ["admin-staff"],
    queryFn: () => api.get("/admin/staff").then((r) => r.data),
    enabled: tab === "staff",
  });
  const { data: complaints = [] } = useQuery({
    queryKey: ["admin-complaints"],
    queryFn: () => api.get("/admin/complaints").then((r) => r.data),
    enabled: tab === "complaints",
  });
  const { data: auditLogs = [] } = useQuery({
    queryKey: ["admin-audit"],
    queryFn: () => api.get("/admin/audit-logs").then((r) => r.data),
    enabled: tab === "audit",
  });

  const [connForm, setConnForm] = useState({ shop_id: "", driver_id: "" });
  const [commForm, setCommForm] = useState({
    name: "", platform_commission_percent: 10, driver_base_pay: 20, driver_per_can_pay: 5, delivery_charge_default: 15,
  });
  const [heroForm, setHeroForm] = useState({ headline: "", subheadline: "" });
  const [areaForm, setAreaForm] = useState({ name: "", city: "Hyderabad", pin_codes: "" });
  const [staffForm, setStaffForm] = useState({ full_name: "", email: "", phone: "", password: "", role_code: "OPERATIONS_ADMIN" });

  const decideShop = async (id, decision) => {
    try {
      await api.post(`/admin/shops/${id}/decision`, { decision });
      qc.invalidateQueries({ queryKey: ["admin-shops"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
      notify(`Shop ${decision.toLowerCase()}d.`);
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const decideDriver = async (id, decision) => {
    try {
      await api.post(`/admin/drivers/${id}/decision`, { decision });
      qc.invalidateQueries({ queryKey: ["admin-drivers"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
      notify(`Driver ${decision.toLowerCase()}d.`);
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const downloadReport = async (type, format) => {
    try {
      const resp = await api.get(`/admin/reports/${type}?format=${format}`, { responseType: "blob" });
      const url = URL.createObjectURL(resp.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jalgo_${type}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const m = overview?.metrics || {};
  const liveMarkers = [
    ...(live?.drivers || []).map((d) => ({ lat: d.latitude, lng: d.longitude, label: `Driver: ${d.full_name}` })),
    ...(live?.active_orders || [])
      .filter((o) => o.delivery_lat != null && o.delivery_lng != null)
      .map((o) => ({ lat: o.delivery_lat, lng: o.delivery_lng, label: `Order: ${o.order_number}` })),
  ];

  const navWithBadges = NAV.map((n) => {
    if (n.key === "shops") return { ...n, badge: m.pending_shop_registrations || 0 };
    if (n.key === "drivers") return { ...n, badge: m.pending_driver_approvals || 0 };
    return n;
  });

  return (
    <DashboardLayout
      portalName="JalGo Control"
      portalBadge="ADMIN"
      navItems={navWithBadges}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {toast && <div className="rounded-xl bg-[#082E59] text-white text-xs font-medium px-4 py-3 shadow-lg">{toast}</div>}

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Shops" value={m.total_shops ?? 0} icon={Building2} accent="navy" subtitle={`${m.active_shops ?? 0} active · ${m.pending_shop_registrations ?? 0} pending`} onClick={() => setTab("shops")} />
            <StatCard label="Total Drivers" value={m.total_drivers ?? 0} icon={Truck} accent="blue" subtitle={`${m.available_drivers ?? 0} available · ${m.pending_driver_approvals ?? 0} pending`} onClick={() => setTab("drivers")} />
            <StatCard label="Total Orders" value={m.total_orders ?? 0} icon={ClipboardList} accent="navy" subtitle={`${m.active_deliveries ?? 0} active · ${m.unassigned_orders ?? 0} unassigned`} onClick={() => setTab("orders")} />
            <StatCard label="Completed Deliveries" value={m.completed_deliveries ?? 0} icon={ShieldCheck} accent="emerald" subtitle={`${m.failed_deliveries ?? 0} failed`} onClick={() => setTab("live")} />
            <StatCard label="Total Revenue" value={formatINR(m.total_revenue)} icon={Wallet} accent="emerald" onClick={() => setTab("finance")} />
            <StatCard label="Driver Earnings" value={formatINR(m.driver_earnings)} icon={Wallet} accent="blue" onClick={() => setTab("finance")} />
            <StatCard label="Pending Payouts" value={formatINR(m.pending_payouts)} icon={AlertTriangle} accent="amber" onClick={() => setTab("finance")} />
            <StatCard label="Realtime Bus" value={overview?.redis_connected ? "Redis Live" : "Local Hub"} icon={Activity} accent={overview?.redis_connected ? "emerald" : "amber"} onClick={() => setTab("live")} />
          </div>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#082E59] dark:text-white flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#1677FF]" /> Connected Interfaces & APK Quick-Connect
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  All dashboards and the Android APK share this single backend & database. Click to open or copy links.
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setTab("connections")}>
                <Link2 className="h-3.5 w-3.5" /> Manage Shop ↔ Driver Links
              </Button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {[
                { label: "Shop Owner Portal", url: `${window.location.origin}/register/shop`, openUrl: "/register/shop" },
                { label: "Delivery Partner Portal", url: `${window.location.origin}/register/driver`, openUrl: "/register/driver" },
                { label: "Customer Tracking", url: `${window.location.origin}/track`, openUrl: "/track" },
                { label: "APK / API Backend URL", url: API_BASE_URL, openUrl: API_BASE_URL.replace(/\/api\/v1\/?$/, "/docs") },
              ].map((link) => (
                <div key={link.label} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/70 space-y-2">
                  <p className="font-bold text-[#082E59] dark:text-white">{link.label}</p>
                  <p className="text-[10px] text-slate-500 truncate">{link.url}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard?.writeText(link.url); notify(`Copied ${link.label} URL.`); }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1677FF] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                    <a
                      href={link.openUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#1677FF]"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              For the <strong>JalGo Partner</strong> Android APK: use <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">http://10.0.2.2:8000/api/v1</code> on an Android Emulator, or <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">http://&lt;YOUR-PC-LAN-IP&gt;:8000/api/v1</code> on a physical phone over Wi-Fi.
            </p>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-bold text-[#082E59] dark:text-white">External Integration Configuration Status</h3>
            <div className="grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
              {Object.entries(overview?.integrations || {}).map(([k, v]) => (
                <div key={k} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between gap-2">
                  <span className="font-medium capitalize">{k.replaceAll("_", " ")}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${v === true || v === "postgresql" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
                    {typeof v === "string" ? v : v ? "Configured" : "Needs Key"}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "shops" && (
        <Card className="space-y-4">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Shop Registration & Account Control</h3>
          {shops.length === 0 ? (
            <EmptyState icon={Building2} title="No shops registered yet" description="Real shop registrations will appear here for verification." />
          ) : (
            <div className="space-y-3">
              {shops.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#082E59] dark:text-white">{s.shop_name}</p>
                    <p className="text-slate-500">{s.owner_name} · {s.mobile_number} · {s.city} ({s.pin_code}) · Docs: {s.documents_count}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={s.approval_status} />
                    {s.approval_status === "PENDING" && (
                      <>
                        <Button size="sm" variant="success" onClick={() => decideShop(s.id, "APPROVE")}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => decideShop(s.id, "REJECT")}>Reject</Button>
                      </>
                    )}
                    {s.approval_status === "APPROVED" && (
                      <Button size="sm" variant="danger" onClick={() => decideShop(s.id, "SUSPEND")}>Suspend</Button>
                    )}
                    {s.approval_status === "SUSPENDED" && (
                      <Button size="sm" variant="success" onClick={() => decideShop(s.id, "REACTIVATE")}>Reactivate</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "drivers" && (
        <Card className="space-y-4">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Delivery Partner Verification & Control</h3>
          {drivers.length === 0 ? (
            <EmptyState icon={Truck} title="No drivers registered yet" description="Real driver applications will appear here for verification." />
          ) : (
            <div className="space-y-3">
              {drivers.map((d) => (
                <div key={d.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#082E59] dark:text-white">{d.full_name}</p>
                    <p className="text-slate-500">
                      {d.mobile_number} · {d.city} · {d.vehicles?.[0]?.registration_number || "No vehicle"} · Docs: {d.documents_count}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={d.availability_status} />
                    <StatusBadge value={d.approval_status} />
                    {d.approval_status === "PENDING" && (
                      <>
                        <Button size="sm" variant="success" onClick={() => decideDriver(d.id, "APPROVE")}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => decideDriver(d.id, "REJECT")}>Reject</Button>
                      </>
                    )}
                    {d.approval_status === "APPROVED" && (
                      <Button size="sm" variant="danger" onClick={() => decideDriver(d.id, "SUSPEND")}>Suspend</Button>
                    )}
                    {d.approval_status === "SUSPENDED" && (
                      <Button size="sm" variant="success" onClick={() => decideDriver(d.id, "REACTIVATE")}>Reactivate</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "connections" && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Manually Connect Shop & Driver</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.post("/admin/connections", {
                    shop_id: connForm.shop_id || shops[0]?.id,
                    driver_id: connForm.driver_id || drivers[0]?.id,
                  });
                  qc.invalidateQueries({ queryKey: ["admin-connections"] });
                  notify("Connection established.");
                } catch (err) {
                  notify(getApiError(err));
                }
              }}
              className="grid sm:grid-cols-3 gap-3 items-end"
            >
              <Select label="Shop" value={connForm.shop_id || shops[0]?.id || ""} onChange={(e) => setConnForm((p) => ({ ...p, shop_id: e.target.value }))}>
                {shops.map((s) => <option key={s.id} value={s.id}>{s.shop_name}</option>)}
              </Select>
              <Select label="Driver" value={connForm.driver_id || drivers[0]?.id || ""} onChange={(e) => setConnForm((p) => ({ ...p, driver_id: e.target.value }))}>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </Select>
              <Button type="submit" disabled={shops.length === 0 || drivers.length === 0}>Connect</Button>
            </form>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">All Shop-Driver Relationships</h3>
            {connections.length === 0 ? (
              <EmptyState icon={Link2} title="No connections yet" description="Connections created by shops, drivers, or admins appear here." />
            ) : (
              connections.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs">
                  <span><strong>{c.shop_name}</strong> ↔ <strong>{c.driver_name}</strong> ({c.initiated_by})</span>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={c.status} />
                    {c.status !== "DISCONNECTED" && (
                      <Button size="sm" variant="ghost" onClick={async () => { await api.delete(`/admin/connections/${c.id}`); qc.invalidateQueries({ queryKey: ["admin-connections"] }); }}>
                        Disconnect
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === "orders" && (
        <Card className="space-y-4">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Platform Order Control</h3>
          {orders.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No orders on platform yet" description="Orders created by approved shops will appear here." />
          ) : (
            <div className="space-y-3">
              {orders.map((o) => (
                <div key={o.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#082E59] dark:text-white">{o.order_number} · {o.shop_name}</p>
                    <p className="text-slate-500">Customer: {o.customer_name} · Driver: {o.driver_name || "Unassigned"} · {o.total_cans_qty} cans · {formatINR(o.total_amount)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={o.payment_status} />
                    <StatusBadge value={o.status} />
                    {!["DELIVERED", "CANCELLED"].includes(o.status) && drivers.length > 0 && (
                      <Select
                        className="w-40 py-1.5 text-xs"
                        defaultValue=""
                        onChange={async (e) => {
                          if (!e.target.value) return;
                          await api.post(`/admin/orders/${o.id}/assign`, { driver_id: e.target.value });
                          qc.invalidateQueries({ queryKey: ["admin-orders"] });
                          notify("Order assigned by Admin.");
                        }}
                      >
                        <option value="">Assign driver...</option>
                        {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                      </Select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "live" && (
        <div className="space-y-4">
          <LiveTrackingMap markers={liveMarkers} height="400px" />
          <div className="grid lg:grid-cols-2 gap-4">
            <Card className="space-y-3">
              <h3 className="text-sm font-bold text-[#082E59] dark:text-white">Active Drivers Sharing Real GPS</h3>
              {(live?.drivers || []).length === 0 ? (
                <EmptyState title="No drivers sharing GPS right now" description="Drivers appear here only when actively sharing real device coordinates." />
              ) : (
                live.drivers.map((d) => <DriverLocationMarker key={d.driver_id} driver={d} />)
              )}
            </Card>
            <Card className="space-y-3">
              <h3 className="text-sm font-bold text-[#082E59] dark:text-white">Ongoing & Unassigned Orders</h3>
              {(live?.active_orders || []).length === 0 ? (
                <EmptyState title="No ongoing orders" description="Active deliveries appear here in real time." />
              ) : (
                live.active_orders.map((o) => (
                  <div key={o.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold">{o.order_number}</p>
                      <p className="text-slate-500">{o.delivery_address}</p>
                    </div>
                    <StatusBadge value={o.status} />
                  </div>
                ))
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "finance" && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Create Commission Rule</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api.post("/admin/finance/commissions", {
                  ...commForm,
                  platform_commission_percent: Number(commForm.platform_commission_percent),
                  driver_base_pay: Number(commForm.driver_base_pay),
                  driver_per_can_pay: Number(commForm.driver_per_can_pay),
                  delivery_charge_default: Number(commForm.delivery_charge_default),
                });
                qc.invalidateQueries({ queryKey: ["admin-commissions"] });
                notify("Commission rule saved.");
              }}
              className="grid sm:grid-cols-5 gap-3 items-end"
            >
              <Input label="Rule Name" value={commForm.name} onChange={(e) => setCommForm((p) => ({ ...p, name: e.target.value }))} required />
              <Input label="Platform %" type="number" value={commForm.platform_commission_percent} onChange={(e) => setCommForm((p) => ({ ...p, platform_commission_percent: e.target.value }))} />
              <Input label="Driver Base (INR)" type="number" value={commForm.driver_base_pay} onChange={(e) => setCommForm((p) => ({ ...p, driver_base_pay: e.target.value }))} />
              <Input label="Per Can (INR)" type="number" value={commForm.driver_per_can_pay} onChange={(e) => setCommForm((p) => ({ ...p, driver_per_can_pay: e.target.value }))} />
              <Button type="submit">Add Rule</Button>
            </form>
            <div className="pt-2 space-y-2 text-xs">
              {commissions.map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between">
                  <span className="font-semibold">{c.name} ({c.scope})</span>
                  <span>Platform {c.platform_commission_percent}% · Base {formatINR(c.driver_base_pay)} + {formatINR(c.driver_per_can_pay)}/can</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Payment Records</h3>
            {payments.length === 0 ? (
              <EmptyState title="No payments yet" description="Razorpay and Cash on Delivery records appear here." />
            ) : (
              payments.map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between text-xs">
                  <span>{p.provider} · {p.payment_method} · {formatINR(p.amount)}</span>
                  <StatusBadge value={p.status} />
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === "config" && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Public Website Hero Content</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api.put("/admin/config/website-settings/hero", {
                  value: {
                    headline: heroForm.headline,
                    subheadline: heroForm.subheadline,
                    primary_cta: "Register Your Shop",
                    secondary_cta: "Become a Delivery Partner",
                  },
                });
                qc.invalidateQueries({ queryKey: ["public-website"] });
                notify("Website hero content updated in database.");
              }}
              className="space-y-3"
            >
              <Input label="Hero Headline" value={heroForm.headline} onChange={(e) => setHeroForm((p) => ({ ...p, headline: e.target.value }))} placeholder="Water Delivered. Business Connected." required />
              <Input label="Hero Subheadline" value={heroForm.subheadline} onChange={(e) => setHeroForm((p) => ({ ...p, subheadline: e.target.value }))} required />
              <Button type="submit">Save Website Copy</Button>
            </form>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Add Service Area</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api.post("/admin/config/service-areas", {
                  name: areaForm.name,
                  city: areaForm.city,
                  pin_codes: areaForm.pin_codes.split(",").map((x) => x.trim()).filter(Boolean),
                });
                setAreaForm({ name: "", city: "Hyderabad", pin_codes: "" });
                notify("Service area added.");
              }}
              className="space-y-3"
            >
              <Input label="Area Name" value={areaForm.name} onChange={(e) => setAreaForm((p) => ({ ...p, name: e.target.value }))} placeholder="Madhapur Zone" required />
              <Input label="City" value={areaForm.city} onChange={(e) => setAreaForm((p) => ({ ...p, city: e.target.value }))} required />
              <Input label="PIN Codes (comma separated)" value={areaForm.pin_codes} onChange={(e) => setAreaForm((p) => ({ ...p, pin_codes: e.target.value }))} placeholder="500081, 500033" />
              <Button type="submit">Add Area</Button>
            </form>
          </Card>

          <Card className="lg:col-span-2 space-y-2 text-xs">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Active Platform Settings</h3>
            {(configData?.admin_settings || []).map((s) => (
              <div key={s.key} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold">{s.key}</p>
                  <p className="text-slate-500">{s.description}</p>
                </div>
                <code className="px-2 py-1 rounded bg-slate-200/70 dark:bg-slate-800">{JSON.stringify(s.value)}</code>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === "staff" && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Provision Admin User</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.post("/admin/staff", staffForm);
                  qc.invalidateQueries({ queryKey: ["admin-staff"] });
                  setStaffForm({ full_name: "", email: "", phone: "", password: "", role_code: "OPERATIONS_ADMIN" });
                  notify("Admin account created.");
                } catch (err) {
                  notify(getApiError(err));
                }
              }}
              className="grid sm:grid-cols-3 gap-3"
            >
              <Input label="Name" value={staffForm.full_name} onChange={(e) => setStaffForm((p) => ({ ...p, full_name: e.target.value }))} required />
              <Input label="Email" type="email" value={staffForm.email} onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))} required />
              <Input label="Phone" value={staffForm.phone} onChange={(e) => setStaffForm((p) => ({ ...p, phone: e.target.value }))} required />
              <Input label="Password" type="password" value={staffForm.password} onChange={(e) => setStaffForm((p) => ({ ...p, password: e.target.value }))} required />
              <Select label="Role" value={staffForm.role_code} onChange={(e) => setStaffForm((p) => ({ ...p, role_code: e.target.value }))}>
                <option value="OPERATIONS_ADMIN">Operations Admin</option>
                <option value="VERIFICATION_ADMIN">Verification Admin</option>
                <option value="FINANCE_ADMIN">Finance Admin</option>
                <option value="SUPPORT_ADMIN">Support Admin</option>
              </Select>
              <div className="flex items-end"><Button type="submit" className="w-full">Create Admin</Button></div>
            </form>
          </Card>

          <Card className="space-y-2 text-xs">
            {staff.map((u) => (
              <div key={u.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between">
                <div><p className="font-bold">{u.full_name}</p><p className="text-slate-500">{u.email} · {u.phone}</p></div>
                <StatusBadge value={u.role} />
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === "complaints" && (
        <Card className="space-y-3">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Complaints & Support Tickets</h3>
          {complaints.length === 0 ? (
            <EmptyState title="No open complaints" description="Driver and shop support requests appear here." />
          ) : (
            complaints.map((c) => (
              <div key={c.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[#082E59] dark:text-white">{c.subject} <span className="text-slate-400 font-medium">({c.raised_by_role} · {c.category})</span></p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{c.description}</p>
                  {c.resolution_notes && (
                    <p className="text-emerald-700 dark:text-emerald-300 mt-1"><strong>Resolution:</strong> {c.resolution_notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={c.status} />
                  {c.status !== "RESOLVED" && (
                    <Button
                      size="sm"
                      variant="success"
                      onClick={async () => {
                        const note = window.prompt("Enter resolution note for this user:", "Reviewed and resolved by JalGo Admin.");
                        if (!note) return;
                        try {
                          await api.post(`/admin/complaints/${c.id}/resolve`, { status: "RESOLVED", resolution_notes: note });
                          qc.invalidateQueries({ queryKey: ["admin-complaints"] });
                          notify("Ticket resolved.");
                        } catch (err) {
                          notify(getApiError(err));
                        }
                      }}
                    >
                      Resolve
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </Card>
      )}

      {tab === "reports" && (
        <Card className="space-y-4">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Export Database Reports</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            {["orders", "shops", "drivers"].map((rt) => (
              <div key={rt} className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <p className="font-bold capitalize text-[#082E59] dark:text-white">{rt} Report</p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => downloadReport(rt, "csv")}><Download className="h-3.5 w-3.5" /> CSV</Button>
                  <Button size="sm" variant="secondary" onClick={() => downloadReport(rt, "pdf")}><Download className="h-3.5 w-3.5" /> PDF</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "audit" && (
        <Card className="space-y-3">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">Platform Audit Logs</h3>
          {auditLogs.length === 0 ? (
            <EmptyState title="No audit events yet" description="All approvals, configuration edits, and financial actions are logged here." />
          ) : (
            <div className="space-y-2 max-h-[500px] overflow-y-auto text-xs">
              {auditLogs.map((l) => (
                <div key={l.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#082E59] dark:text-white">{l.action} · {l.entity_type}</p>
                    <p className="text-slate-500">By {l.actor_role || "SYSTEM"} {l.reason ? `· ${l.reason}` : ""}</p>
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDateTime(l.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </DashboardLayout>
  );
}
