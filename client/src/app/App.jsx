import { useLayoutEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { DocumentMeta } from "./DocumentMeta.jsx";
import { AuthPage } from "../pages/AuthPage.jsx";
import { CookieNotice } from "../components/CookieNotice.jsx";
import { FaqPage } from "../pages/FaqPage.jsx";
import { CookiesPage } from "../pages/CookiesPage.jsx";
import { CalendarPage } from "../pages/CalendarPage.jsx";
import { SlotPage } from "../pages/SlotPage.jsx";
import { RequestsPage } from "../pages/RequestsPage.jsx";
import { RequestPage } from "../pages/RequestPage.jsx";
import { AvailabilityPage } from "../pages/AvailabilityPage.jsx";
import { AdminSettingsPage } from "../pages/AdminSettingsPage.jsx";
import { AdminUserPage, ProfilePage } from "../pages/ProfilePage.jsx";
import { RatingPage } from "../pages/RatingPage.jsx";
import { DancerPage } from "../pages/DancerPage.jsx";
import { LaunchCurtain } from "../launch.js";
import { NotificationsProvider } from "../notifications/NotificationsProvider.jsx";
import { SessionProvider } from "../session/SessionProvider.jsx";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <SessionProvider>
          <LaunchCurtain />
          <NotificationsProvider>
            <DocumentMeta />
            <Routes>
              <Route path="/login" element={<AuthPage />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/cookies" element={<CookiesPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/calendar/proposal/:proposalId" element={<CalendarPage />} />
              <Route path="/slots/:id" element={<SlotPage />} />
              <Route path="/requests" element={<RequestsPage />} />
              <Route path="/requests/:id" element={<RequestPage />} />
              <Route path="/me" element={<ProfilePage />} />
              <Route path="/rating" element={<RatingPage />} />
              <Route path="/admin/users/:id" element={<AdminUserPage />} />
              <Route path="/admin/settings" element={<AdminSettingsPage />} />
              <Route path="/dancers/:id" element={<DancerPage />} />
              <Route path="/me/availability" element={<AvailabilityPage />} />
              <Route path="/admin/slots" element={<Navigate to="/calendar" replace />} />
              <Route path="*" element={<Navigate to="/calendar" replace />} />
            </Routes>
            <CookieNotice />
          </NotificationsProvider>
        </SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
