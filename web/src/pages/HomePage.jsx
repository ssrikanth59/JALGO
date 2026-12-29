import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Droplets,
  MapPin,
  ShieldCheck,
  Truck,
  Wallet,
} from "lucide-react";
import api from "../services/api";
import { PublicLayout } from "../layouts/PublicLayout";
import { Button, Card } from "../components/ui";

export function HomePage() {
  const { data } = useQuery({
    queryKey: ["public-website"],
    queryFn: () => api.get("/public/website").then((r) => r.data),
    staleTime: 60000,
  });

  const hero = data?.settings?.hero || {
    headline: "Water Delivered. Business Connected.",
    subheadline:
      "Real-time smart water delivery, shop operations, and verified partner logistics — starting in Hyderabad, Telangana.",
    primary_cta: "Register Your Shop",
    secondary_cta: "Become a Delivery Partner",
  };
  const announcement = data?.settings?.announcement;

  return (
    <PublicLayout>
      {announcement?.enabled && announcement?.text && (
        <div className="bg-[#1677FF] text-white text-center text-xs font-medium py-2 px-4">
          {announcement.text}
        </div>
      )}

      {/* Hero */}
      <section className="hero-gradient text-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-28 grid lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 space-y-6"
          >
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/12 border border-white/20 text-xs font-semibold text-sky-200 backdrop-blur">
              <MapPin className="h-3.5 w-3.5 text-[#38BDF8]" /> Live Platform · Starting in Hyderabad, Telangana
            </span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              {hero.headline}
            </h1>
            <p className="text-base sm:text-lg text-sky-100/85 max-w-2xl leading-relaxed">
              {hero.subheadline}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link to="/register/shop">
                <Button size="lg" className="bg-[#38BDF8] hover:bg-[#22b1f2] text-[#082E59] font-bold">
                  {hero.primary_cta} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/register/driver">
                <Button
                  size="lg"
                  variant="secondary"
                  className="bg-white/10 hover:bg-white/20 text-white border-white/25 backdrop-blur"
                >
                  {hero.secondary_cta}
                </Button>
              </Link>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-3 text-xs text-sky-200/90">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-[#38BDF8]" /> Admin-verified shops & drivers</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-[#38BDF8]" /> Real device GPS tracking</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-[#38BDF8]" /> Zero fake data</span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="rounded-3xl bg-white/10 border border-white/20 backdrop-blur-xl p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-200">
                  JalGo Ecosystem
                </span>
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="grid gap-3">
                {[
                  { icon: Building2, title: "JalGo Business", desc: "Manage water plants, 20L stock, orders, staff & connected drivers.", to: "/register/shop" },
                  { icon: Truck, title: "JalGo Partner", desc: "Accept jobs, share live device GPS, complete deliveries & track earnings.", to: "/register/driver" },
                  { icon: MapPin, title: "JalGo Track", desc: "Secure live customer tracking link with real delivery milestones.", to: "/track" },
                ].map((p) => (
                  <Link
                    key={p.title}
                    to={p.to}
                    className="flex items-start gap-3.5 p-4 rounded-2xl bg-white/10 hover:bg-white/16 border border-white/15 transition"
                  >
                    <div className="h-10 w-10 rounded-xl bg-[#38BDF8]/20 text-[#38BDF8] flex items-center justify-center shrink-0">
                      <p.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-white">{p.title}</h3>
                      <p className="text-xs text-sky-100/80 mt-0.5">{p.desc}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Benefits */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#1677FF] dark:text-[#38BDF8]">
            Built For Real Operations
          </span>
          <h2 className="text-3xl font-bold text-[#082E59] dark:text-white">
            One Centralized Platform. Three Synchronized Roles.
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Shop Owners, Delivery Partners, and Super Admins run on a single PostgreSQL + FastAPI + WebSocket backbone.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <Card className="space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#082E59] to-[#1677FF] text-white flex items-center justify-center">
              <Building2 className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-[#082E59] dark:text-white">For Shop Owners</h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li>• Track full, reserved, empty & damaged water cans</li>
              <li>• Connect with verified local delivery partners</li>
              <li>• Create orders with real Google Places addresses</li>
              <li>• Download PDF invoices & monitor real revenue</li>
            </ul>
            <Link to="/for-shops" className="inline-flex items-center gap-1 text-xs font-semibold text-[#1677FF]">
              Explore Shop Tools <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>

          <Card className="space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#1677FF] to-[#38BDF8] text-white flex items-center justify-center">
              <Truck className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-[#082E59] dark:text-white">For Delivery Partners</h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li>• Control shifts, availability & service zones</li>
              <li>• Accept delivery jobs with zero double-assignment</li>
              <li>• Share consent-based real GPS during active deliveries</li>
              <li>• Automatic per-order earnings from commission rules</li>
            </ul>
            <Link to="/for-drivers" className="inline-flex items-center gap-1 text-xs font-semibold text-[#1677FF]">
              Explore Driver Tools <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>

          <Card className="space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-400 text-white flex items-center justify-center">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-[#082E59] dark:text-white">JalGo Control (Admin)</h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li>• Verify & approve shop and driver registrations</li>
              <li>• Live operations map & manual reassignment</li>
              <li>• Dynamic commission rules, payouts & website CMS</li>
              <li>• Complete audit trail & CSV/PDF reporting</li>
            </ul>
            <Link to="/login" className="inline-flex items-center gap-1 text-xs font-semibold text-[#1677FF]">
              Authorized Admin Sign In <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
        <Card className="p-8 sm:p-10">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#082E59] dark:text-white">How JalGo Works</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { step: "01", icon: ShieldCheck, title: "Register & Verify", text: "Shops and drivers submit details and documents for admin approval." },
              { step: "02", icon: Droplets, title: "Connect & Stock", text: "Approved shops add products, track can stock, and link nearby drivers." },
              { step: "03", icon: Clock, title: "Assign & Track Live", text: "Orders are locked transactionally and tracked with real device GPS." },
              { step: "04", icon: Wallet, title: "Deliver & Earn", text: "Inventory updates atomically and driver earnings calculate automatically." },
            ].map((s) => (
              <div key={s.step} className="space-y-2.5">
                <span className="text-xs font-extrabold text-[#1677FF] dark:text-[#38BDF8]">STEP {s.step}</span>
                <div className="h-10 w-10 rounded-xl bg-[#1677FF]/10 text-[#1677FF] flex items-center justify-center">
                  <s.icon className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-sm text-[#082E59] dark:text-white">{s.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{s.text}</p>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </PublicLayout>
  );
}
