import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, CheckCircle2, Truck } from "lucide-react";
import { PublicLayout } from "../layouts/PublicLayout";
import { useAuth } from "../context/AuthContext";
import { getApiError } from "../services/api";
import { LocationPicker } from "../maps/MapsComponents";
import { Button, Card, Input, Select, Textarea } from "../components/ui";

export function LoginPage() {
  const { login, dashboardRouteForUser } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const user = await login(identifier, password);
      navigate(dashboardRouteForUser(user));
    } catch (err) {
      setError(getApiError(err, "Invalid credentials"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <Card className="space-y-6 p-8">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold text-[#082E59] dark:text-white">Sign in to JalGo</h1>
            <p className="text-xs text-slate-500">Shop Owners, Delivery Partners & Authorized Admins</p>
          </div>
          {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs p-3">{error}</div>}
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Phone Number or Email"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="9848000000 or name@example.com"
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
            />
            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              {busy ? "Signing in..." : "Sign In"}
            </Button>
          </form>
          <div className="text-center text-xs text-slate-500 space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-700">
            <p>New to JalGo?</p>
            <div className="flex gap-2 justify-center">
              <Link to="/register/shop" className="font-semibold text-[#1677FF] hover:underline">Register Shop</Link>
              <span>·</span>
              <Link to="/register/driver" className="font-semibold text-[#1677FF] hover:underline">Register Driver</Link>
            </div>
          </div>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function RegisterChoicePage() {
  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold text-[#082E59] dark:text-white">Create Your JalGo Account</h1>
          <p className="text-sm text-slate-500">Choose your operational role. Admin accounts cannot be publicly registered.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-6">
          <Card className="p-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-[#082E59] text-white flex items-center justify-center">
                <Building2 className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-bold text-[#082E59] dark:text-white">Shop / Water Plant Owner</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Manage products, 20L water can inventory, customers, orders, staff, invoices, and connected delivery partners.
              </p>
            </div>
            <Link to="/register/shop"><Button className="w-full">Register as Shop Owner</Button></Link>
          </Card>

          <Card className="p-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-[#1677FF] text-white flex items-center justify-center">
                <Truck className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-bold text-[#082E59] dark:text-white">Delivery Partner</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Connect with verified shops, control availability, accept delivery jobs, share real GPS, and track your earnings.
              </p>
            </div>
            <Link to="/register/driver"><Button className="w-full">Register as Delivery Partner</Button></Link>
          </Card>
        </div>
      </div>
    </PublicLayout>
  );
}

export function ShopRegisterPage() {
  const { registerShop } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    full_name: "", phone: "", email: "", password: "",
    shop_name: "", business_type: "WATER_PLANT",
    full_address: "", locality: "", city: "Hyderabad", district: "Hyderabad", state: "Telangana", pin_code: "",
    latitude: null, longitude: null, google_place_id: "",
    daily_supply_capacity: 200, min_order_quantity: 1, drivers_required: 2,
    gst_number: "", business_registration_number: "",
  });

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await registerShop({
        ...form,
        daily_supply_capacity: Number(form.daily_supply_capacity || 0),
        min_order_quantity: Number(form.min_order_quantity || 1),
        drivers_required: Number(form.drivers_required || 0),
      });
      navigate("/shop");
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-12">
        <Card className="p-6 sm:p-8 space-y-6">
          <div>
            <span className="text-xs font-bold text-[#1677FF] uppercase">JalGo Business Registration</span>
            <h1 className="text-2xl font-bold text-[#082E59] dark:text-white mt-1">Register Your Water Shop</h1>
            <div className="flex gap-2 mt-4">
              {[1, 2, 3].map((s) => (
                <div key={s} className={`h-1.5 flex-1 rounded-full ${step >= s ? "bg-[#1677FF]" : "bg-slate-200 dark:bg-slate-700"}`} />
              ))}
            </div>
          </div>

          {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs p-3">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            {step === 1 && (
              <div className="grid sm:grid-cols-2 gap-4">
                <Input label="Owner Full Name" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} required />
                <Input label="Shop / Plant Name" value={form.shop_name} onChange={(e) => set("shop_name", e.target.value)} required />
                <Input label="Mobile Number" value={form.phone} onChange={(e) => set("phone", e.target.value)} required />
                <Input label="Email Address" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required />
                <Input label="Create Password (min 8 chars)" type="password" value={form.password} onChange={(e) => set("password", e.target.value)} required />
                <Select label="Business Type" value={form.business_type} onChange={(e) => set("business_type", e.target.value)}>
                  <option value="WATER_PLANT">RO Water Plant</option>
                  <option value="DISTRIBUTOR">Water Distributor</option>
                  <option value="RETAIL_SHOP">Retail Water Shop</option>
                </Select>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <LocationPicker value={form} onChange={(updated) => setForm((p) => ({ ...p, ...updated }))} />
                <Textarea label="Complete Business Address" value={form.full_address} onChange={(e) => set("full_address", e.target.value)} required />
                <div className="grid sm:grid-cols-3 gap-4">
                  <Input label="Locality" value={form.locality} onChange={(e) => set("locality", e.target.value)} />
                  <Input label="City" value={form.city} onChange={(e) => set("city", e.target.value)} required />
                  <Input label="PIN Code" value={form.pin_code} onChange={(e) => set("pin_code", e.target.value)} required />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid sm:grid-cols-2 gap-4">
                <Input label="Daily Supply Capacity (Cans)" type="number" value={form.daily_supply_capacity} onChange={(e) => set("daily_supply_capacity", e.target.value)} />
                <Input label="Min Order Quantity" type="number" value={form.min_order_quantity} onChange={(e) => set("min_order_quantity", e.target.value)} />
                <Input label="Drivers Required" type="number" value={form.drivers_required} onChange={(e) => set("drivers_required", e.target.value)} />
                <Input label="GST Number (Optional)" value={form.gst_number} onChange={(e) => set("gst_number", e.target.value)} />
                <Input label="Business Reg. Number (Optional)" value={form.business_registration_number} onChange={(e) => set("business_registration_number", e.target.value)} />
                <div className="sm:col-span-2 text-xs text-slate-500 bg-sky-50 dark:bg-slate-900/50 p-3 rounded-xl flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#1677FF] shrink-0 mt-0.5" />
                  After submitting, you can upload your ID, GST, and water quality documents inside your Shop Dashboard for Super Admin verification.
                </div>
              </div>
            )}

            <div className="flex justify-between pt-3">
              {step > 1 ? (
                <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}>Back</Button>
              ) : <div />}
              {step < 3 ? (
                <Button type="button" onClick={() => setStep(step + 1)}>Next Step</Button>
              ) : (
                <Button type="submit" disabled={busy}>{busy ? "Submitting..." : "Submit Shop Registration"}</Button>
              )}
            </div>
          </form>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function DriverRegisterPage() {
  const { registerDriver } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    full_name: "", phone: "", email: "", password: "",
    address: "", city: "Hyderabad", state: "Telangana", pin_code: "",
    vehicle_type: "AUTO", vehicle_registration_number: "", vehicle_capacity_cans: 20,
    license_number: "", employment_type: "FULL_TIME", preferred_location: "",
    experience_years: 1,
  });
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await registerDriver({
        ...form,
        email: form.email || undefined,
        vehicle_capacity_cans: Number(form.vehicle_capacity_cans || 10),
        experience_years: Number(form.experience_years || 0),
      });
      navigate("/driver");
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-12">
        <Card className="p-6 sm:p-8 space-y-6">
          <div>
            <span className="text-xs font-bold text-[#1677FF] uppercase">JalGo Partner Registration</span>
            <h1 className="text-2xl font-bold text-[#082E59] dark:text-white mt-1">Become a Delivery Partner</h1>
          </div>
          {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs p-3">{error}</div>}
          <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4">
            <Input label="Full Name" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} required />
            <Input label="Mobile Number" value={form.phone} onChange={(e) => set("phone", e.target.value)} required />
            <Input label="Email (Optional)" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
            <Input label="Password (min 8 chars)" type="password" value={form.password} onChange={(e) => set("password", e.target.value)} required />
            <div className="sm:col-span-2">
              <Input label="Current Address" value={form.address} onChange={(e) => set("address", e.target.value)} required />
            </div>
            <Input label="City" value={form.city} onChange={(e) => set("city", e.target.value)} required />
            <Input label="Preferred Service Area" value={form.preferred_location} onChange={(e) => set("preferred_location", e.target.value)} placeholder="e.g. Madhapur, KPHB" />
            <Select label="Vehicle Type" value={form.vehicle_type} onChange={(e) => set("vehicle_type", e.target.value)}>
              <option value="BIKE">Bike / Two-Wheeler</option>
              <option value="AUTO">Cargo Auto</option>
              <option value="MINI_TRUCK">Mini Truck</option>
              <option value="CARGO_VAN">Cargo Van</option>
            </Select>
            <Input label="Vehicle Registration #" value={form.vehicle_registration_number} onChange={(e) => set("vehicle_registration_number", e.target.value)} placeholder="TS09AB1234" required />
            <Input label="Vehicle Capacity (Cans)" type="number" value={form.vehicle_capacity_cans} onChange={(e) => set("vehicle_capacity_cans", e.target.value)} required />
            <Input label="Driving Licence #" value={form.license_number} onChange={(e) => set("license_number", e.target.value)} />
            <Select label="Work Preference" value={form.employment_type} onChange={(e) => set("employment_type", e.target.value)}>
              <option value="FULL_TIME">Full-Time</option>
              <option value="PART_TIME">Part-Time</option>
            </Select>
            <Input label="Experience (Years)" type="number" step="0.5" value={form.experience_years} onChange={(e) => set("experience_years", e.target.value)} />
            <div className="sm:col-span-2 pt-2">
              <Button type="submit" className="w-full" size="lg" disabled={busy}>
                {busy ? "Submitting..." : "Submit Driver Registration"}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </PublicLayout>
  );
}
