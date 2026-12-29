import React from "react";
import { motion } from "framer-motion";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { Eye, EyeOff, Inbox, X } from "lucide-react";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function Card({ className, children, ...props }) {
  return (
    <div className={cn("glass-panel rounded-2xl p-5", className)} {...props}>
      {children}
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  ...props
}) {
  const variants = {
    primary:
      "bg-[#1677FF] hover:bg-[#0f62d9] text-white shadow-sm shadow-[#1677FF]/25",
    navy: "bg-[#082E59] hover:bg-[#0b3c73] text-white",
    secondary:
      "bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[#172B4D] dark:text-slate-100 border border-slate-200 dark:border-slate-700",
    danger: "bg-rose-600 hover:bg-rose-700 text-white",
    success: "bg-emerald-600 hover:bg-emerald-700 text-white",
    ghost:
      "hover:bg-[#1677FF]/10 text-[#082E59] dark:text-sky-200",
  };
  const sizes = {
    sm: "px-3 py-1.5 text-xs rounded-lg",
    md: "px-4 py-2.5 text-sm rounded-xl",
    lg: "px-6 py-3 text-sm font-semibold rounded-xl",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({ label, error, className, type, ...props }) {
  const [showPassword, setShowPassword] = React.useState(false);
  const isPassword = type === "password";
  const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
          {label}
        </span>
      )}
      <div className="relative">
        <input
          type={resolvedType}
          className={cn(
            "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/70 px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1677FF]/40 focus:border-[#1677FF] transition",
            isPassword && "pr-10",
            error && "border-rose-500 focus:ring-rose-500/30",
            className
          )}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            title={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error && <span className="block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

export function Select({ label, error, children, className, ...props }) {
  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
          {label}
        </span>
      )}
      <select
        className={cn(
          "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/70 px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1677FF]/40 focus:border-[#1677FF] transition",
          error && "border-rose-500",
          className
        )}
        {...props}
      >
        {children}
      </select>
      {error && <span className="block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

export function Textarea({ label, className, ...props }) {
  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
          {label}
        </span>
      )}
      <textarea
        className={cn(
          "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/70 px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1677FF]/40 focus:border-[#1677FF] transition",
          className
        )}
        rows={3}
        {...props}
      />
    </label>
  );
}

const BADGE_STYLES = {
  APPROVED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  CONNECTED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  DELIVERED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  PAID: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  AVAILABLE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  ONLINE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  PENDING: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  PENDING_SHOP: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  PENDING_DRIVER: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  PENDING_ADMIN: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  PENDING_VERIFICATION: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  AWAITING_DRIVER: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  BUSY: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  ASSIGNED: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  ACCEPTED: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  OUT_FOR_DELIVERY: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  PICKED_UP: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
  REACHED_SHOP: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300",
  REACHED_CUSTOMER: "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300",
  REJECTED: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  SUSPENDED: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  CANCELLED: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  DELIVERY_FAILED: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  BLOCKED: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  OFFLINE: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

export function StatusBadge({ value }) {
  const key = String(value || "").toUpperCase();
  const style = BADGE_STYLES[key] || "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
  return (
    <span className={cn("inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide whitespace-nowrap", style)}>
      {key.replaceAll("_", " ")}
    </span>
  );
}

export function StatCard({ label, value, icon: Icon, accent = "blue", subtitle, onClick }) {
  const accents = {
    blue: "from-[#1677FF] to-[#38BDF8]",
    navy: "from-[#082E59] to-[#1677FF]",
    emerald: "from-emerald-500 to-teal-400",
    amber: "from-amber-500 to-orange-400",
    rose: "from-rose-500 to-pink-400",
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") onClick(); } : undefined}
      className={cn(
        "glass-panel rounded-2xl p-5 flex items-start justify-between gap-3 transition-all",
        onClick && "cursor-pointer hover:border-[#1677FF]/45 hover:-translate-y-0.5 hover:shadow-md"
      )}
    >
      <div className="space-y-1">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <p className="text-2xl font-bold tracking-tight text-[#082E59] dark:text-white">{value}</p>
        {subtitle && <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {Icon && (
        <div className={cn("h-10 w-10 rounded-xl bg-gradient-to-br text-white flex items-center justify-center shrink-0 shadow-sm", accents[accent])}>
          <Icon className="h-5 w-5" />
        </div>
      )}
    </motion.div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      <div className="h-14 w-14 rounded-2xl bg-[#1677FF]/10 text-[#1677FF] flex items-center justify-center mb-3">
        <Icon className="h-7 w-7" />
      </div>
      <h4 className="text-sm font-semibold text-[#082E59] dark:text-white">{title}</h4>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, maxWidth = "max-w-xl" }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className={cn("glass-panel w-full rounded-2xl overflow-hidden max-h-[90vh] flex flex-col", maxWidth)}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/70 dark:border-slate-700/70">
          <h3 className="text-base font-bold text-[#082E59] dark:text-white">{title}</h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </motion.div>
    </div>
  );
}

export function formatINR(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

export function formatDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
