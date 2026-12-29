import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Menu, Moon, Sun, X } from "lucide-react";
import { JalGoLogo } from "../components/JalGoLogo";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui";

const NAV_LINKS = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/how-it-works", label: "How It Works" },
  { to: "/for-shops", label: "For Shops" },
  { to: "/for-drivers", label: "For Drivers" },
  { to: "/track", label: "Track Order" },
  { to: "/contact", label: "Contact" },
];

export function PublicLayout({ children }) {
  const { dark, toggleTheme } = useTheme();
  const { user, dashboardRouteForUser } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-water-mesh">
      <header className="sticky top-0 z-40 glass-panel border-b border-slate-200/60 dark:border-slate-800/70 rounded-none">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="shrink-0">
            <JalGoLogo size={32} showTagline={false} />
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `px-3 py-2 rounded-lg text-sm font-medium transition ${
                    isActive
                      ? "bg-[#1677FF]/10 text-[#1677FF] dark:text-[#38BDF8]"
                      : "text-slate-600 dark:text-slate-300 hover:text-[#082E59] dark:hover:text-white"
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <Button size="sm" onClick={() => navigate(dashboardRouteForUser(user))}>
                Dashboard
              </Button>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => navigate("/login")}>
                  Sign In
                </Button>
                <Button size="sm" onClick={() => navigate("/register")}>
                  Get Started
                </Button>
              </div>
            )}
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="lg:hidden border-t border-slate-200/60 dark:border-slate-800 px-4 py-3 space-y-1 bg-white/95 dark:bg-[#081a30]/95">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setMenuOpen(false)}
                className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-[#1677FF]/10"
              >
                {l.label}
              </Link>
            ))}
            {!user && (
              <div className="flex gap-2 pt-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => { setMenuOpen(false); navigate("/login"); }}>
                  Sign In
                </Button>
                <Button size="sm" className="flex-1" onClick={() => { setMenuOpen(false); navigate("/register"); }}>
                  Register
                </Button>
              </div>
            )}
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#082E59] text-sky-100 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <JalGoLogo size={34} showTagline light />
            <p className="text-xs text-sky-200/80 leading-relaxed">
              Smart water delivery, shop operations, and real-time logistics platform starting in Hyderabad, Telangana, India.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-white text-sm mb-3">Platform</h4>
            <ul className="space-y-2 text-xs text-sky-200/80">
              <li><Link to="/for-shops" className="hover:text-white">JalGo Business (Shops)</Link></li>
              <li><Link to="/for-drivers" className="hover:text-white">JalGo Partner (Drivers)</Link></li>
              <li><Link to="/track" className="hover:text-white">JalGo Track (Customers)</Link></li>
              <li><Link to="/how-it-works" className="hover:text-white">How It Works</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-white text-sm mb-3">Company</h4>
            <ul className="space-y-2 text-xs text-sky-200/80">
              <li><Link to="/about" className="hover:text-white">About JalGo</Link></li>
              <li><Link to="/services" className="hover:text-white">Services</Link></li>
              <li><Link to="/faqs" className="hover:text-white">FAQs</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-white text-sm mb-3">Legal</h4>
            <ul className="space-y-2 text-xs text-sky-200/80">
              <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-white">Terms & Conditions</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-[11px] text-sky-200/70">
          © {new Date().getFullYear()} JalGo · Hyderabad, Telangana, India
        </div>
      </footer>
    </div>
  );
}
