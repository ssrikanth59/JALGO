import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Building2, CheckCircle2, Mail, MapPin, Phone, Truck } from "lucide-react";
import { PublicLayout } from "../layouts/PublicLayout";
import { Button, Card } from "../components/ui";

function SimpleInfoPage({ eyebrow, title, subtitle, children }) {
  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#1677FF] dark:text-[#38BDF8]">
            {eyebrow}
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#082E59] dark:text-white">{title}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
        </div>
        {children}
      </div>
    </PublicLayout>
  );
}

export function AboutPage() {
  return (
    <SimpleInfoPage
      eyebrow="About JalGo"
      title="Modernizing Water Distribution Across Hyderabad"
      subtitle="JalGo connects verified water plants, independent delivery partners, and customers with transparent real-time logistics."
    >
      <Card className="space-y-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        <p>
          Local drinking water delivery relies on trust, timely dispatch, and accurate tracking of returnable 20-litre water cans. JalGo replaces phone-call confusion and paper ledgers with one unified, cloud-ready SaaS platform.
        </p>
        <p>
          Every shop owner, delivery partner, order, empty-can return, GPS ping, and financial transaction is stored in a single authoritative database with full role-based security and audit trails.
        </p>
      </Card>
    </SimpleInfoPage>
  );
}

export function HowItWorksPage() {
  const steps = [
    ["1. Registration & Verification", "Shop owners and delivery partners register online and upload compliance documents. Super Admin verifies and approves each account."],
    ["2. Shop-Driver Network", "Approved shops and drivers discover each other and establish verified connections before dispatching orders."],
    ["3. Order Creation & Inventory Lock", "Shops create orders using real customer addresses and Google Places/GPS coordinates. Stock is reserved atomically."],
    ["4. Real-Time Delivery Execution", "Drivers accept jobs with conflict protection, progress through strict delivery milestones, and share consent-based GPS."],
    ["5. Completion, Returns & Earnings", "Upon delivery, inventory updates automatically, empty cans are logged, and driver earnings compute from configured commission rules."],
  ];
  return (
    <SimpleInfoPage eyebrow="Workflow" title="How JalGo Works" subtitle="An auditable end-to-end workflow from plant registration to doorstep delivery.">
      <div className="grid gap-4">
        {steps.map(([t, d]) => (
          <Card key={t} className="space-y-1.5">
            <h3 className="font-bold text-[#082E59] dark:text-white">{t}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">{d}</p>
          </Card>
        ))}
      </div>
    </SimpleInfoPage>
  );
}

export function ForShopsPage() {
  return (
    <SimpleInfoPage eyebrow="JalGo Business" title="Built for Water Plant & Shop Owners" subtitle="Complete operational control from stockroom to doorstep.">
      <div className="grid sm:grid-cols-2 gap-4">
        {["Multi-branch Business Profile", "20L & Multi-size Product Catalog", "Full / Empty / Damaged Can Inventory", "Verified Driver Network & Dispatch", "PDF Tax Invoices & Revenue Tracking", "Role-based Shop Staff Accounts"].map((item) => (
          <Card key={item} className="flex items-center gap-3 text-sm font-medium text-[#082E59] dark:text-white">
            <CheckCircle2 className="h-5 w-5 text-[#1677FF] shrink-0" /> {item}
          </Card>
        ))}
      </div>
      <div className="text-center">
        <Link to="/register/shop"><Button size="lg"><Building2 className="h-4 w-4" /> Register Your Shop</Button></Link>
      </div>
    </SimpleInfoPage>
  );
}

export function ForDriversPage() {
  return (
    <SimpleInfoPage eyebrow="JalGo Partner" title="Drive & Deliver with Transparency" subtitle="Flexible shifts, verified shop connections, and automatic earnings tracking.">
      <div className="grid sm:grid-cols-2 gap-4">
        {["Simple Mobile-First Registration", "Go Online / Offline & Shift Attendance", "Connect With Multiple Approved Shops", "Clear Job Earnings Before Acceptance", "Consent-Based GPS Sharing", "Pending, Approved & Paid Payout History"].map((item) => (
          <Card key={item} className="flex items-center gap-3 text-sm font-medium text-[#082E59] dark:text-white">
            <CheckCircle2 className="h-5 w-5 text-[#1677FF] shrink-0" /> {item}
          </Card>
        ))}
      </div>
      <div className="text-center">
        <Link to="/register/driver"><Button size="lg"><Truck className="h-4 w-4" /> Become a Delivery Partner</Button></Link>
      </div>
    </SimpleInfoPage>
  );
}

export function ServicesPage() {
  return (
    <SimpleInfoPage eyebrow="Services" title="Core Platform Capabilities" subtitle="Purpose-built logistics software for packaged drinking water businesses.">
      <div className="grid md:grid-cols-3 gap-4">
        {[
          ["Real-Time Dispatch", "Direct driver assignment, open job offers to connected drivers, or admin dispatch assistance."],
          ["Live GPS & Tracking", "Browser Geolocation + native Expo driver app background tracking with secure customer links."],
          ["Payments & Payouts", "Razorpay online payment verification, webhook reconciliation, COD tracking, and driver payout approvals."],
        ].map(([t, d]) => (
          <Card key={t} className="space-y-2">
            <h3 className="font-bold text-[#082E59] dark:text-white">{t}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{d}</p>
          </Card>
        ))}
      </div>
    </SimpleInfoPage>
  );
}

export function ContactPage() {
  return (
    <SimpleInfoPage eyebrow="Contact" title="Reach the JalGo Operations Team" subtitle="Serving Hyderabad, Telangana with nationwide expansion support.">
      <div className="grid md:grid-cols-3 gap-4">
        <Card className="flex items-start gap-3">
          <MapPin className="h-5 w-5 text-[#1677FF] mt-0.5" />
          <div className="text-xs"><p className="font-bold text-[#082E59] dark:text-white">Office</p><p className="text-slate-500 mt-0.5">Hyderabad, Telangana, India</p></div>
        </Card>
        <Card className="flex items-start gap-3">
          <Mail className="h-5 w-5 text-[#1677FF] mt-0.5" />
          <div className="text-xs"><p className="font-bold text-[#082E59] dark:text-white">Email</p><p className="text-slate-500 mt-0.5">support@jalgo.in</p></div>
        </Card>
        <Card className="flex items-start gap-3">
          <Phone className="h-5 w-5 text-[#1677FF] mt-0.5" />
          <div className="text-xs"><p className="font-bold text-[#082E59] dark:text-white">Support Desk</p><p className="text-slate-500 mt-0.5">Configure via Admin Settings</p></div>
        </Card>
      </div>
    </SimpleInfoPage>
  );
}

export function FaqsPage() {
  const faqs = [
    ["Can anyone register as a Super Admin?", "No. Public Super Admin registration is strictly prohibited. Admin accounts are provisioned securely by platform operators."],
    ["When is a driver's GPS shared?", "Only after the driver grants explicit consent, enables location sharing, and is active on duty. Coordinates are never fabricated or simulated."],
    ["How are online payments verified?", "JalGo verifies Razorpay signatures server-side and reconciles signed webhooks. Orders are never marked paid solely from frontend state."],
    ["Does JalGo require dummy data to work?", "No. All dashboards start with clean zero states and populate strictly from real database records."],
  ];
  const [open, setOpen] = useState(0);
  return (
    <SimpleInfoPage eyebrow="FAQs" title="Frequently Asked Questions" subtitle="Clear answers about JalGo security, tracking, and operations.">
      <div className="space-y-3">
        {faqs.map(([q, a], idx) => (
          <Card key={q} className="cursor-pointer" onClick={() => setOpen(open === idx ? -1 : idx)}>
            <h3 className="text-sm font-bold text-[#082E59] dark:text-white">{q}</h3>
            {open === idx && <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">{a}</p>}
          </Card>
        ))}
      </div>
    </SimpleInfoPage>
  );
}

export function PrivacyPage() {
  return (
    <SimpleInfoPage eyebrow="Legal" title="Privacy Policy" subtitle="Effective for JalGo Platform users in India.">
      <Card className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
        <p>JalGo collects account, verification document, business address, and consent-based GPS location data strictly to operate water delivery workflows, verify partners, and enable real-time tracking for authorized parties.</p>
        <p>Tenant isolation ensures shops cannot access another shop's private orders, drivers cannot access another driver's jobs or GPS history, and customers can view only their own delivery via an unguessable tracking token.</p>
      </Card>
    </SimpleInfoPage>
  );
}

export function TermsPage() {
  return (
    <SimpleInfoPage eyebrow="Legal" title="Terms & Conditions" subtitle="Operating rules for Shops, Delivery Partners, and platform users.">
      <Card className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
        <p>All shops and delivery partners must submit accurate registration details and valid supporting documents. Accounts may be suspended if compliance standards, safety obligations, or payment terms are violated.</p>
        <p>Commission rules, delivery charges, and payout schedules are dynamically configured by JalGo Control and recorded transparently in audit logs.</p>
      </Card>
    </SimpleInfoPage>
  );
}
