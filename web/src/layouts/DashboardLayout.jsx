import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, ExternalLink, LogOut, Menu, Moon, Sun, Wifi, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { JalGoLogo } from "../components/JalGoLogo";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useRealtime } from "../hooks/useRealtime";
import api, { API_BASE_URL } from "../services/api";
import { formatDateTime } from "../components/ui";

export function DashboardLayout({
  portalName,
  portalBadge,
  navItems = [],
  activeTab,
  onSelectTab,
  children,
}) {
  const { user, logout } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get("/notifications").then((r) => r.data),
    refetchInterval: 30000,
  });

  useRealtime("/notifications", () => {
    qc.invalidateQueries({ queryKey: ["notifications"] });
  }, Boolean(user));

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const markAllRead = async () => {
    await api.post("/notifications/read-all");
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-slate-200/60 dark:border-slate-800/80">
        <JalGoLogo size={30} />
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1677FF] dark:text-[#38BDF8]">
            {portalName}
          </span>
          {portalBadge && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#082E59]/10 dark:bg-sky-400/15 text-[#082E59] dark:text-sky-200">
              {portalBadge}
            </span>
          )}
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => {
                onSelectTab(item.key);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                active
                  ? "bg-gradient-to-r from-[#1677FF] to-[#0e5fd1] text-white shadow-sm shadow-[#1677FF]/25"
                  : "text-slate-600 dark:text-slate-300 hover:bg-[#1677FF]/10 hover:text-[#082E59] dark:hover:text-white"
              }`}
            >
              {Icon && <Icon className="h-4 w-4 shrink-0" />}
              <span className="truncate">{item.label}</span>
              {item.badge > 0 && (
                <span className={`ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full ${active ? "bg-white/25 text-white" : "bg-amber-100 text-amber-800"}`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200/60 dark:border-slate-800/80 space-y-1.5">
        <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Connected Portals
        </p>
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <Link to="/" className="px-2 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 hover:bg-[#1677FF]/10 text-slate-700 dark:text-slate-200 font-medium text-center truncate">
            Website
          </Link>
          <Link to="/track" className="px-2 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 hover:bg-[#1677FF]/10 text-slate-700 dark:text-slate-200 font-medium text-center truncate">
            Track Order
          </Link>
          <Link to="/register/shop" target="_blank" className="px-2 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 hover:bg-[#1677FF]/10 text-slate-700 dark:text-slate-200 font-medium text-center truncate">
            Shop Signup
          </Link>
          <Link to="/register/driver" target="_blank" className="px-2 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 hover:bg-[#1677FF]/10 text-slate-700 dark:text-slate-200 font-medium text-center truncate">
            Driver Signup
          </Link>
        </div>
        <a
          href={API_BASE_URL.replace(/\/api\/v1\/?$/, "/docs")}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold text-[#1677FF] dark:text-[#38BDF8] hover:bg-[#1677FF]/10"
        >
          API Docs <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <div className="p-4 border-t border-slate-200/60 dark:border-slate-800/80 space-y-3">
        <div className="px-2">
          <p className="text-xs font-semibold text-[#082E59] dark:text-white truncate">{user?.full_name}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email || user?.phone}</p>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-water-mesh">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col glass-panel rounded-none border-r border-slate-200/70 dark:border-slate-800/80 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#081a30] h-full shadow-xl flex flex-col">
            <button
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-4 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 glass-panel rounded-none border-b border-slate-200/60 dark:border-slate-800/70 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-[#082E59] dark:text-white truncate">
              {navItems.find((i) => i.key === activeTab)?.label || portalName}
            </h1>
          </div>

          <div className="flex items-center gap-2 relative">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Wifi className="h-3 w-3" /> Connected
            </span>
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {(notifData?.unread_count || 0) > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {notifData.unread_count}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] glass-panel rounded-2xl p-3 shadow-xl z-50">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/60 dark:border-slate-700">
                  <span className="text-xs font-bold text-[#082E59] dark:text-white">Notifications</span>
                  <button onClick={markAllRead} className="text-[11px] text-[#1677FF] font-semibold cursor-pointer">
                    Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-2">
                  {(notifData?.items || []).length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">No notifications yet</p>
                  ) : (
                    notifData.items.map((n) => (
                      <div
                        key={n.id}
                        className={`p-2.5 rounded-xl text-xs ${n.is_read ? "bg-slate-50 dark:bg-slate-900/40" : "bg-[#1677FF]/10"}`}
                      >
                        <p className="font-semibold text-[#082E59] dark:text-white">{n.title}</p>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                        <p className="text-[10px] text-slate-400 mt-1">{formatDateTime(n.created_at)}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
