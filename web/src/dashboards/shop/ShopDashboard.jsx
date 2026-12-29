import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Boxes,
  Building2,
  ClipboardList,
  Download,
  ExternalLink,
  Headphones,
  LayoutDashboard,
  MapPin,
  Package,
  Plus,
  Truck,
  Upload,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api, { getApiError } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useRealtime } from "../../hooks/useRealtime";
import { DashboardLayout } from "../../layouts/DashboardLayout";
import { DriverLocationMarker, LiveTrackingMap, LocationPicker } from "../../maps/MapsComponents";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  StatCard,
  StatusBadge,
  Textarea,
  formatDateTime,
  formatINR,
} from "../../components/ui";

const NAV = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "profile", label: "Business Profile", icon: Building2 },
  { key: "products", label: "Products", icon: Package },
  { key: "inventory", label: "Inventory", icon: Boxes },
  { key: "drivers", label: "Drivers & Network", icon: Truck },
  { key: "orders", label: "Orders & Dispatch", icon: ClipboardList },
  { key: "tracking", label: "Live Tracking", icon: MapPin },
  { key: "finance", label: "Financials", icon: Wallet },
  { key: "staff", label: "Staff", icon: Users },
  { key: "support", label: "Admin Support", icon: Headphones },
];

export function ShopDashboard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState("overview");
  const [toast, setToast] = useState("");
  const [productModal, setProductModal] = useState(false);
  const [orderModal, setOrderModal] = useState(false);
  const [staffModal, setStaffModal] = useState(false);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  };

  useRealtime(
    user?.shop_id ? `/shop/${user.shop_id}` : null,
    () => {
      qc.invalidateQueries({ queryKey: ["shop-overview"] });
      qc.invalidateQueries({ queryKey: ["shop-orders"] });
      qc.invalidateQueries({ queryKey: ["shop-connections"] });
    },
    Boolean(user?.shop_id)
  );

  const { data: overview } = useQuery({
    queryKey: ["shop-overview"],
    queryFn: () => api.get("/shop/overview").then((r) => r.data),
  });
  const { data: profile } = useQuery({
    queryKey: ["shop-profile"],
    queryFn: () => api.get("/shop/profile").then((r) => r.data),
    enabled: tab === "profile",
  });
  const { data: products = [] } = useQuery({
    queryKey: ["shop-products"],
    queryFn: () => api.get("/shop/products").then((r) => r.data),
  });
  const { data: stockTxns = [] } = useQuery({
    queryKey: ["shop-stock-txns"],
    queryFn: () => api.get("/shop/inventory/transactions").then((r) => r.data),
    enabled: tab === "inventory",
  });
  const { data: connections = [] } = useQuery({
    queryKey: ["shop-connections"],
    queryFn: () => api.get("/shop/connections").then((r) => r.data),
  });
  const { data: browseDrivers = [] } = useQuery({
    queryKey: ["shop-browse-drivers"],
    queryFn: () => api.get("/shop/drivers/browse").then((r) => r.data),
    enabled: tab === "drivers",
  });
  const { data: orders = [] } = useQuery({
    queryKey: ["shop-orders"],
    queryFn: () => api.get("/shop/orders").then((r) => r.data),
  });
  const { data: finance } = useQuery({
    queryKey: ["shop-finance"],
    queryFn: () => api.get("/shop/finance/summary").then((r) => r.data),
    enabled: tab === "finance",
  });
  const { data: staff = [] } = useQuery({
    queryKey: ["shop-staff"],
    queryFn: () => api.get("/shop/staff").then((r) => r.data),
    enabled: tab === "staff",
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["my-docs"],
    queryFn: () => api.get("/documents/mine").then((r) => r.data),
    enabled: tab === "profile",
  });
  const { data: myTickets = [] } = useQuery({
    queryKey: ["my-tickets"],
    queryFn: () => api.get("/notifications/complaints/mine").then((r) => r.data),
    enabled: tab === "support",
  });
  const [ticketForm, setTicketForm] = useState({ category: "ACCOUNT", subject: "", description: "" });

  // Form states
  const [prodForm, setProdForm] = useState({
    name: "", size_label: "20L Can", volume_liters: 20, unit_price: 40,
    delivery_charge: 10, empty_can_deposit: 0, initial_full_cans: 0, low_stock_threshold: 10,
  });
  const [orderForm, setOrderForm] = useState({
    customer_name: "", customer_phone: "", full_address: "", locality: "",
    city: "Hyderabad", state: "Telangana", pin_code: "", latitude: null, longitude: null,
    google_place_id: "", product_id: "", quantity: 1, payment_method: "CASH_ON_DELIVERY", customer_notes: "",
  });
  const [staffForm, setStaffForm] = useState({
    full_name: "", phone: "", email: "", password: "", staff_role: "SHOP_DISPATCHER",
  });
  const [adjustForm, setAdjustForm] = useState({
    product_id: "", txn_type: "STOCK_IN", bucket: "FULL", quantity: 10, reason: "",
  });

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      await api.post("/shop/products", {
        ...prodForm,
        volume_liters: Number(prodForm.volume_liters),
        unit_price: Number(prodForm.unit_price),
        delivery_charge: Number(prodForm.delivery_charge),
        empty_can_deposit: Number(prodForm.empty_can_deposit),
        initial_full_cans: Number(prodForm.initial_full_cans),
        low_stock_threshold: Number(prodForm.low_stock_threshold),
      });
      qc.invalidateQueries({ queryKey: ["shop-products"] });
      qc.invalidateQueries({ queryKey: ["shop-overview"] });
      setProductModal(false);
      notify("Product added successfully.");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    try {
      await api.post("/shop/orders", {
        customer_name: orderForm.customer_name,
        customer_phone: orderForm.customer_phone,
        full_address: orderForm.full_address,
        locality: orderForm.locality,
        city: orderForm.city,
        state: orderForm.state,
        pin_code: orderForm.pin_code,
        latitude: orderForm.latitude,
        longitude: orderForm.longitude,
        google_place_id: orderForm.google_place_id,
        payment_method: orderForm.payment_method,
        customer_notes: orderForm.customer_notes,
        items: [{ product_id: orderForm.product_id || products[0]?.id, quantity: Number(orderForm.quantity) }],
      });
      qc.invalidateQueries({ queryKey: ["shop-orders"] });
      qc.invalidateQueries({ queryKey: ["shop-products"] });
      qc.invalidateQueries({ queryKey: ["shop-overview"] });
      setOrderModal(false);
      notify("Order created and stock reserved.");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    try {
      await api.post("/shop/inventory/adjust", {
        ...adjustForm,
        product_id: adjustForm.product_id || products[0]?.id,
        quantity: Number(adjustForm.quantity),
      });
      qc.invalidateQueries({ queryKey: ["shop-products"] });
      qc.invalidateQueries({ queryKey: ["shop-stock-txns"] });
      qc.invalidateQueries({ queryKey: ["shop-overview"] });
      notify("Inventory adjusted.");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const handleDocUpload = async (e, docType) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("document_type", docType);
    fd.append("owner_type", "SHOP");
    fd.append("file", file);
    try {
      await api.post("/documents/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      qc.invalidateQueries({ queryKey: ["my-docs"] });
      notify("Document uploaded for admin verification.");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const handleAssign = async (orderId, mode, driverId = null) => {
    try {
      await api.post(`/shop/orders/${orderId}/assign`, { mode, driver_id: driverId });
      qc.invalidateQueries({ queryKey: ["shop-orders"] });
      notify(mode === "DIRECT" ? "Driver assigned." : mode === "OFFER" ? "Job offer sent to connected drivers." : "Admin assistance requested.");
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const downloadInvoice = async (orderId, orderNumber) => {
    try {
      const resp = await api.get(`/shop/orders/${orderId}/invoice`, { responseType: "blob" });
      const url = URL.createObjectURL(resp.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `invoice_${orderNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(getApiError(err));
    }
  };

  const m = overview?.metrics || {};
  const connectedDrivers = connections.filter((c) => c.status === "CONNECTED");
  const trackingMarkers = connectedDrivers
    .filter((d) => d.current_lat != null && d.current_lng != null)
    .map((d) => ({ lat: d.current_lat, lng: d.current_lng, label: `Driver: ${d.driver_name}` }));

  return (
    <DashboardLayout
      portalName="JalGo Business"
      portalBadge={overview?.approval_status || "SHOP"}
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {toast && (
        <div className="rounded-xl bg-[#082E59] text-white text-xs font-medium px-4 py-3 shadow-lg">
          {toast}
        </div>
      )}

      {overview?.approval_status && overview.approval_status !== "APPROVED" && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs flex-1">
            <p className="font-bold text-amber-900 dark:text-amber-200">
              Shop Status: {overview.approval_status}
            </p>
            <p className="text-amber-800 dark:text-amber-300 mt-0.5">
              Upload your documents in Business Profile and wait for Super Admin approval before creating orders or connecting drivers.
              {overview.rejection_reason && ` Reason: ${overview.rejection_reason}`}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setTab("support")}>Contact Admin</Button>
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Orders" value={m.total_orders ?? 0} icon={ClipboardList} accent="navy" onClick={() => setTab("orders")} />
            <StatCard label="Pending Orders" value={m.pending_orders ?? 0} icon={AlertTriangle} accent="amber" onClick={() => setTab("orders")} />
            <StatCard label="Active Deliveries" value={m.active_deliveries ?? 0} icon={Truck} accent="blue" onClick={() => setTab("tracking")} />
            <StatCard label="Completed Deliveries" value={m.completed_deliveries ?? 0} icon={Package} accent="emerald" onClick={() => setTab("orders")} />
            <StatCard label="Full Cans in Stock" value={m.full_cans_stock ?? 0} icon={Boxes} accent="blue" subtitle={`${m.empty_cans_stock ?? 0} empty cans`} onClick={() => setTab("inventory")} />
            <StatCard label="Connected Drivers" value={m.connected_drivers ?? 0} icon={Users} accent="navy" onClick={() => setTab("drivers")} />
            <StatCard label="Total Sales" value={formatINR(m.total_sales)} icon={Wallet} accent="emerald" onClick={() => setTab("finance")} />
            <StatCard label="Outstanding Payments" value={formatINR(m.outstanding_payments)} icon={Wallet} accent="rose" onClick={() => setTab("finance")} />
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#082E59] dark:text-white">Low Stock Alerts</h3>
                <Button size="sm" variant="ghost" onClick={() => setTab("inventory")}>Manage</Button>
              </div>
              {(overview?.low_stock_alerts || []).length === 0 ? (
                <EmptyState title="No low-stock alerts" description="All water products are above their configured threshold." />
              ) : (
                <div className="space-y-2">
                  {overview.low_stock_alerts.map((a) => (
                    <div key={a.product_id} className="flex items-center justify-between text-xs p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                      <span className="font-semibold">{a.product_name} ({a.size_label})</span>
                      <span className="text-amber-700 font-bold">{a.full_cans_qty} left (min {a.low_stock_threshold})</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#082E59] dark:text-white">Quick Actions</h3>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Button onClick={() => { setTab("products"); setProductModal(true); }}><Plus className="h-4 w-4" /> Add Product</Button>
                <Button variant="navy" onClick={() => { setTab("orders"); setOrderModal(true); }}><Plus className="h-4 w-4" /> Create Order</Button>
                <Button variant="secondary" onClick={() => setTab("drivers")}><Truck className="h-4 w-4" /> Browse Drivers</Button>
                <Button variant="secondary" onClick={() => setTab("tracking")}><MapPin className="h-4 w-4" /> Live Driver Map</Button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "profile" && profile && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Business Details</h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div><p className="text-slate-400">Shop Name</p><p className="font-semibold mt-0.5">{profile.shop_name}</p></div>
              <div><p className="text-slate-400">Owner</p><p className="font-semibold mt-0.5">{profile.owner_name}</p></div>
              <div><p className="text-slate-400">Phone</p><p className="font-semibold mt-0.5">{profile.mobile_number}</p></div>
              <div><p className="text-slate-400">Email</p><p className="font-semibold mt-0.5">{profile.email}</p></div>
              <div className="sm:col-span-2"><p className="text-slate-400">Address</p><p className="font-semibold mt-0.5">{profile.full_address}, {profile.city} {profile.pin_code}</p></div>
              <div><p className="text-slate-400">Daily Capacity</p><p className="font-semibold mt-0.5">{profile.daily_supply_capacity} cans/day</p></div>
              <div><p className="text-slate-400">GSTIN</p><p className="font-semibold mt-0.5">{profile.gst_number || "Not provided"}</p></div>
            </div>
          </Card>

          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Compliance Documents</h3>
            <div className="grid sm:grid-cols-2 gap-2">
              {["IDENTITY_PROOF", "BUSINESS_REGISTRATION", "GST_CERTIFICATE", "WATER_QUALITY_CERT"].map((dt) => (
                <label key={dt} className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#1677FF]/40 px-3 py-2.5 text-xs font-semibold text-[#1677FF] hover:bg-[#1677FF]/5 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" /> {dt.replaceAll("_", " ")}
                  <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => handleDocUpload(e, dt)} />
                </label>
              ))}
            </div>
            <div className="space-y-2 pt-2">
              {docs.length === 0 ? (
                <p className="text-xs text-slate-400">No documents uploaded yet.</p>
              ) : (
                docs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                    <span className="truncate font-medium">{d.document_type}: {d.file_name}</span>
                    <StatusBadge value={d.verification_status} />
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === "products" && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Water Products</h3>
            <Button size="sm" onClick={() => setProductModal(true)}><Plus className="h-4 w-4" /> Add Product</Button>
          </div>
          {products.length === 0 ? (
            <EmptyState icon={Package} title="No products added yet" description="Add your 20L water cans or other water products to start creating orders." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3">Size</th>
                    <th className="py-2.5 px-3">Price</th>
                    <th className="py-2.5 px-3">Delivery</th>
                    <th className="py-2.5 px-3">Deposit</th>
                    <th className="py-2.5 px-3">Full Stock</th>
                    <th className="py-2.5 px-3">Available</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-3 font-semibold text-[#082E59] dark:text-white">{p.name}</td>
                      <td className="py-3 px-3">{p.size_label}</td>
                      <td className="py-3 px-3">{formatINR(p.unit_price)}</td>
                      <td className="py-3 px-3">{formatINR(p.delivery_charge)}</td>
                      <td className="py-3 px-3">{formatINR(p.empty_can_deposit)}</td>
                      <td className="py-3 px-3 font-bold">{p.inventory?.full_cans_qty ?? 0}</td>
                      <td className="py-3 px-3 text-emerald-600 font-bold">{p.inventory?.available_qty ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "inventory" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Adjust Stock</h3>
            <form onSubmit={handleAdjustStock} className="space-y-3">
              <Select label="Product" value={adjustForm.product_id || products[0]?.id || ""} onChange={(e) => setAdjustForm((p) => ({ ...p, product_id: e.target.value }))}>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.size_label})</option>)}
              </Select>
              <Select label="Transaction Type" value={adjustForm.txn_type} onChange={(e) => setAdjustForm((p) => ({ ...p, txn_type: e.target.value }))}>
                <option value="STOCK_IN">Add Full Cans (Stock In)</option>
                <option value="STOCK_OUT">Remove Full Cans (Stock Out)</option>
                <option value="EMPTY_RETURNED">Record Empty Cans Returned</option>
                <option value="DAMAGED">Mark Damaged Cans</option>
                <option value="ADJUSTMENT">Exact Count Adjustment</option>
              </Select>
              <Input label="Quantity" type="number" min="0" value={adjustForm.quantity} onChange={(e) => setAdjustForm((p) => ({ ...p, quantity: e.target.value }))} required />
              <Input label="Reason / Note" value={adjustForm.reason} onChange={(e) => setAdjustForm((p) => ({ ...p, reason: e.target.value }))} />
              <Button type="submit" className="w-full" disabled={products.length === 0}>Apply Stock Update</Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Recent Stock Transactions</h3>
            {stockTxns.length === 0 ? (
              <EmptyState title="No stock movements yet" description="Stock additions, order reservations, and returns will appear here." />
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {stockTxns.map((t) => (
                  <div key={t.id} className="flex items-center justify-between text-xs p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                    <div>
                      <p className="font-semibold text-[#082E59] dark:text-white">{t.product_name} · {t.txn_type.replaceAll("_", " ")}</p>
                      <p className="text-[11px] text-slate-500">{t.reason || t.bucket} · {formatDateTime(t.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <span className={`font-bold ${t.quantity_delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {t.quantity_delta >= 0 ? `+${t.quantity_delta}` : t.quantity_delta}
                      </span>
                      <p className="text-[10px] text-slate-400">Bal: {t.balance_after}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "drivers" && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Shop-Driver Connections</h3>
            {connections.length === 0 ? (
              <EmptyState icon={Truck} title="No driver connections yet" description="Invite approved delivery partners from the list below." />
            ) : (
              <div className="space-y-2.5">
                {connections.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs">
                    <div>
                      <p className="font-bold text-[#082E59] dark:text-white">{c.driver_name} ({c.driver_phone})</p>
                      <p className="text-slate-500">{c.driver_city} · Initiated by {c.initiated_by}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={c.availability_status} />
                      <StatusBadge value={c.status} />
                      {c.status === "PENDING_SHOP" && (
                        <>
                          <Button size="sm" variant="success" onClick={async () => { await api.post(`/shop/connections/${c.id}/approve`); qc.invalidateQueries({ queryKey: ["shop-connections"] }); }}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={async () => { await api.post(`/shop/connections/${c.id}/reject`); qc.invalidateQueries({ queryKey: ["shop-connections"] }); }}>Reject</Button>
                        </>
                      )}
                      {c.status === "CONNECTED" && (
                        <Button size="sm" variant="ghost" onClick={async () => { await api.post(`/shop/connections/${c.id}/remove`); qc.invalidateQueries({ queryKey: ["shop-connections"] }); }}>Remove</Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Browse Approved Drivers</h3>
            {browseDrivers.length === 0 ? (
              <EmptyState title="No approved drivers available" description="Once drivers register and are approved by Super Admin, they appear here." />
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {browseDrivers.map((d) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#082E59] dark:text-white text-sm">{d.full_name}</p>
                        <p className="text-slate-500">{d.city}{d.distance_km != null ? ` · ${d.distance_km} km away` : ""}</p>
                      </div>
                      <StatusBadge value={d.availability_status} />
                    </div>
                    {d.vehicles?.[0] && (
                      <p className="text-slate-600 dark:text-slate-300">
                        {d.vehicles[0].vehicle_type} · {d.vehicles[0].registration_number} ({d.vehicles[0].capacity_cans} cans)
                      </p>
                    )}
                    {d.connection_status ? (
                      <StatusBadge value={d.connection_status} />
                    ) : (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={async () => {
                          try {
                            await api.post("/shop/connections/request", { driver_id: d.id });
                            qc.invalidateQueries({ queryKey: ["shop-browse-drivers"] });
                            qc.invalidateQueries({ queryKey: ["shop-connections"] });
                            notify(`Invitation sent to ${d.full_name}.`);
                          } catch (err) {
                            notify(getApiError(err));
                          }
                        }}
                      >
                        Send Connection Request
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "orders" && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Orders & Dispatch</h3>
            <Button size="sm" onClick={() => setOrderModal(true)} disabled={products.length === 0}>
              <Plus className="h-4 w-4" /> Create Order
            </Button>
          </div>
          {orders.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No orders yet" description="Create your first real customer delivery order once approved and stocked." />
          ) : (
            <div className="space-y-3">
              {orders.map((o) => (
                <div key={o.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-sm text-[#082E59] dark:text-white">{o.order_number}</span>
                      <span className="ml-2 text-slate-500">{o.customer?.full_name} · {o.customer?.phone}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={o.payment_status} />
                      <StatusBadge value={o.status} />
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    {o.delivery_address?.full_address} · <strong>{o.total_cans_qty} cans</strong> · <strong>{formatINR(o.total_amount)}</strong>
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {!o.assigned_driver && !["DELIVERED", "CANCELLED"].includes(o.status) && (
                      <>
                        {connectedDrivers.map((cd) => (
                          <Button key={cd.driver_id} size="sm" variant="secondary" onClick={() => handleAssign(o.id, "DIRECT", cd.driver_id)}>
                            Assign {cd.driver_name}
                          </Button>
                        ))}
                        <Button size="sm" onClick={() => handleAssign(o.id, "OFFER")}>Offer to Connected</Button>
                        <Button size="sm" variant="ghost" onClick={() => handleAssign(o.id, "ADMIN_ASSIST")}>Ask Admin Help</Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => downloadInvoice(o.id, o.order_number)}>
                      <Download className="h-3.5 w-3.5" /> Invoice PDF
                    </Button>
                    <a
                      href={`/track/${o.tracking_token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#1677FF] font-semibold inline-flex items-center gap-1 px-2"
                    >
                      Customer Track Link <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "tracking" && (
        <div className="space-y-4">
          <LiveTrackingMap markers={trackingMarkers} />
          <Card className="space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Connected Drivers Live GPS</h3>
            {connectedDrivers.length === 0 ? (
              <EmptyState icon={MapPin} title="No connected drivers" description="Connect with approved delivery partners to monitor live locations." />
            ) : (
              <div className="space-y-2.5">
                {connectedDrivers.map((d) => (
                  <DriverLocationMarker
                    key={d.id}
                    driver={{
                      full_name: d.driver_name,
                      latitude: d.current_lat,
                      longitude: d.current_lng,
                      last_location_at: d.last_location_at,
                      availability_status: d.availability_status,
                    }}
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "finance" && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Daily Revenue" value={formatINR(finance?.daily_revenue)} icon={Wallet} accent="emerald" />
            <StatCard label="Weekly Revenue" value={formatINR(finance?.weekly_revenue)} icon={Wallet} accent="blue" />
            <StatCard label="Monthly Revenue" value={formatINR(finance?.monthly_revenue)} icon={Wallet} accent="navy" />
            <StatCard label="Payments Received" value={formatINR(finance?.payments_received)} icon={Wallet} accent="emerald" subtitle={`Pending: ${formatINR(finance?.pending_payments)}`} />
          </div>
          <Card className="space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Product-wise Sales (Real DB Data)</h3>
            {(finance?.product_wise_sales || []).length === 0 ? (
              <EmptyState title="No completed sales yet" description="Sales chart populates strictly from delivered orders." />
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={finance.product_wise_sales}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="product_name" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="revenue" fill="#1677FF" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "staff" && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Shop Staff</h3>
            <Button size="sm" onClick={() => setStaffModal(true)}><UserPlus className="h-4 w-4" /> Add Staff</Button>
          </div>
          {staff.length === 0 ? (
            <EmptyState icon={Users} title="No staff accounts yet" description="Add Shop Managers or Dispatchers with role-based permissions." />
          ) : (
            <div className="space-y-2">
              {staff.map((s) => (
                <div key={s.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs">
                  <div>
                    <p className="font-bold text-[#082E59] dark:text-white">{s.full_name}</p>
                    <p className="text-slate-500">{s.email} · {s.phone}</p>
                  </div>
                  <StatusBadge value={s.staff_role} />
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "support" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 space-y-4">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">Contact JalGo Admin</h3>
            <p className="text-xs text-slate-500">Directly message Super Admin about approvals, driver connections, payments, or orders.</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.post("/notifications/complaints", ticketForm);
                  setTicketForm({ category: "ACCOUNT", subject: "", description: "" });
                  qc.invalidateQueries({ queryKey: ["my-tickets"] });
                  notify("Support ticket sent directly to Admin.");
                } catch (err) {
                  notify(getApiError(err));
                }
              }}
              className="space-y-3"
            >
              <Select label="Category" value={ticketForm.category} onChange={(e) => setTicketForm((p) => ({ ...p, category: e.target.value }))}>
                <option value="ACCOUNT">Account / Approval</option>
                <option value="DELIVERY">Driver / Delivery</option>
                <option value="PAYMENT">Payment / Invoice</option>
                <option value="OTHER">Other</option>
              </Select>
              <Input label="Subject" value={ticketForm.subject} onChange={(e) => setTicketForm((p) => ({ ...p, subject: e.target.value }))} required />
              <Textarea label="Message" value={ticketForm.description} onChange={(e) => setTicketForm((p) => ({ ...p, description: e.target.value }))} required />
              <Button type="submit" className="w-full">Send to Admin</Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 space-y-3">
            <h3 className="text-base font-bold text-[#082E59] dark:text-white">My Support History</h3>
            {myTickets.length === 0 ? (
              <EmptyState icon={Headphones} title="No tickets submitted" description="Messages you send to JalGo Admin and their resolutions appear here." />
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

      {/* Modals */}
      <Modal open={productModal} onClose={() => setProductModal(false)} title="Add Water Product">
        <form onSubmit={handleCreateProduct} className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Input label="Product Name" value={prodForm.name} onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))} placeholder="RO Purified Drinking Water" required /></div>
          <Input label="Size Label" value={prodForm.size_label} onChange={(e) => setProdForm((p) => ({ ...p, size_label: e.target.value }))} required />
          <Input label="Volume (Litres)" type="number" value={prodForm.volume_liters} onChange={(e) => setProdForm((p) => ({ ...p, volume_liters: e.target.value }))} required />
          <Input label="Unit Price (INR)" type="number" value={prodForm.unit_price} onChange={(e) => setProdForm((p) => ({ ...p, unit_price: e.target.value }))} required />
          <Input label="Delivery Charge (INR)" type="number" value={prodForm.delivery_charge} onChange={(e) => setProdForm((p) => ({ ...p, delivery_charge: e.target.value }))} />
          <Input label="Empty Can Deposit (INR)" type="number" value={prodForm.empty_can_deposit} onChange={(e) => setProdForm((p) => ({ ...p, empty_can_deposit: e.target.value }))} />
          <Input label="Initial Full Cans" type="number" value={prodForm.initial_full_cans} onChange={(e) => setProdForm((p) => ({ ...p, initial_full_cans: e.target.value }))} />
          <div className="sm:col-span-2 pt-2"><Button type="submit" className="w-full">Save Product</Button></div>
        </form>
      </Modal>

      <Modal open={orderModal} onClose={() => setOrderModal(false)} title="Create Delivery Order" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Customer Name" value={orderForm.customer_name} onChange={(e) => setOrderForm((p) => ({ ...p, customer_name: e.target.value }))} required />
            <Input label="Customer Phone" value={orderForm.customer_phone} onChange={(e) => setOrderForm((p) => ({ ...p, customer_phone: e.target.value }))} required />
          </div>
          <LocationPicker value={orderForm} onChange={(updated) => setOrderForm((p) => ({ ...p, ...updated }))} />
          <Textarea label="Full Delivery Address" value={orderForm.full_address} onChange={(e) => setOrderForm((p) => ({ ...p, full_address: e.target.value }))} required />
          <div className="grid sm:grid-cols-3 gap-3">
            <Input label="Locality" value={orderForm.locality} onChange={(e) => setOrderForm((p) => ({ ...p, locality: e.target.value }))} />
            <Input label="City" value={orderForm.city} onChange={(e) => setOrderForm((p) => ({ ...p, city: e.target.value }))} required />
            <Input label="PIN Code" value={orderForm.pin_code} onChange={(e) => setOrderForm((p) => ({ ...p, pin_code: e.target.value }))} required />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Select label="Product" value={orderForm.product_id || products[0]?.id || ""} onChange={(e) => setOrderForm((p) => ({ ...p, product_id: e.target.value }))}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.size_label}) - {formatINR(p.unit_price)}</option>)}
            </Select>
            <Input label="Quantity" type="number" min="1" value={orderForm.quantity} onChange={(e) => setOrderForm((p) => ({ ...p, quantity: e.target.value }))} required />
            <Select label="Payment Method" value={orderForm.payment_method} onChange={(e) => setOrderForm((p) => ({ ...p, payment_method: e.target.value }))}>
              <option value="CASH_ON_DELIVERY">Cash on Delivery</option>
              <option value="ONLINE_RAZORPAY">Online (Razorpay)</option>
            </Select>
          </div>
          <Button type="submit" className="w-full" size="lg">Confirm Order</Button>
        </form>
      </Modal>

      <Modal open={staffModal} onClose={() => setStaffModal(false)} title="Add Shop Staff">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api.post("/shop/staff", staffForm);
              qc.invalidateQueries({ queryKey: ["shop-staff"] });
              setStaffModal(false);
              notify("Shop staff account created.");
            } catch (err) {
              notify(getApiError(err));
            }
          }}
          className="space-y-3"
        >
          <Input label="Full Name" value={staffForm.full_name} onChange={(e) => setStaffForm((p) => ({ ...p, full_name: e.target.value }))} required />
          <Input label="Phone" value={staffForm.phone} onChange={(e) => setStaffForm((p) => ({ ...p, phone: e.target.value }))} required />
          <Input label="Email" type="email" value={staffForm.email} onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))} required />
          <Input label="Password" type="password" value={staffForm.password} onChange={(e) => setStaffForm((p) => ({ ...p, password: e.target.value }))} required />
          <Select label="Role" value={staffForm.staff_role} onChange={(e) => setStaffForm((p) => ({ ...p, staff_role: e.target.value }))}>
            <option value="SHOP_MANAGER">Shop Manager</option>
            <option value="SHOP_DISPATCHER">Shop Dispatcher</option>
          </Select>
          <Button type="submit" className="w-full">Create Staff Account</Button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
