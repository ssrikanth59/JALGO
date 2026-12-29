import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { HomePage } from "./pages/HomePage";
import {
  AboutPage,
  ContactPage,
  FaqsPage,
  ForDriversPage,
  ForShopsPage,
  HowItWorksPage,
  PrivacyPage,
  ServicesPage,
  TermsPage,
} from "./pages/InfoPages";
import {
  DriverRegisterPage,
  LoginPage,
  RegisterChoicePage,
  ShopRegisterPage,
} from "./pages/AuthPages";
import { TrackPage } from "./pages/TrackPage";
import { ShopDashboard } from "./dashboards/shop/ShopDashboard";
import { DriverDashboard } from "./dashboards/driver/DriverDashboard";
import { AdminDashboard } from "./dashboards/admin/AdminDashboard";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Website */}
              <Route path="/" element={<HomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/how-it-works" element={<HowItWorksPage />} />
              <Route path="/for-shops" element={<ForShopsPage />} />
              <Route path="/for-drivers" element={<ForDriversPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/faqs" element={<FaqsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />

              {/* Auth */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterChoicePage />} />
              <Route path="/register/shop" element={<ShopRegisterPage />} />
              <Route path="/register/driver" element={<DriverRegisterPage />} />

              {/* Customer Tracking (JalGo Track) */}
              <Route path="/track" element={<TrackPage />} />
              <Route path="/track/:token" element={<TrackPage />} />

              {/* Operational Dashboards */}
              <Route
                path="/shop/*"
                element={
                  <ProtectedRoute allow={["SHOP"]}>
                    <ShopDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/driver/*"
                element={
                  <ProtectedRoute allow={["DRIVER"]}>
                    <DriverDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/*"
                element={
                  <ProtectedRoute allow={["ADMIN"]}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
