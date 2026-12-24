import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { Fragment, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router';
import { Layout } from '@/components/Layout';
import { InstallAppProvider } from '@/components/common/install-app';
import { LoadingBlock } from '@/components/common/page';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { accessScope, AuthProvider, useAuth } from '@/lib/auth';
import { createQueryClient } from '@/lib/query-client';
import { markAppStarted } from '@/lib/splash';
import { AdminOverviewPage } from '@/pages/AdminOverviewPage';
import { AdminPlansPage } from '@/pages/AdminPlansPage';
import { AdminTenantDetailPage } from '@/pages/AdminTenantDetailPage';
import { AdminTenantsPage } from '@/pages/AdminTenantsPage';
import { AdminUsersPage } from '@/pages/AdminUsersPage';
import { AvailabilityPage } from '@/pages/AvailabilityPage';
import { BookingsPage } from '@/pages/BookingsPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { AdminChannelsPage, ChannelsPage } from '@/pages/ChannelsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DeletedBookingsPage } from '@/pages/DeletedBookingsPage';
import { LoginPage } from '@/pages/LoginPage';
import { HomePage } from '@/pages/HomePage';
import { GuestsPage } from '@/pages/GuestsPage';
import { LeasesPage } from '@/pages/LeasesPage';
import { PropertiesPage } from '@/pages/PropertiesPage';
import { PropertyDetailPage } from '@/pages/PropertyDetailPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { RoomDetailPage } from '@/pages/RoomDetailPage';
import { UsersPage } from '@/pages/UsersPage';
import './index.css';

// Khi PWA được mở lại từ nền hoặc khôi phục từ bộ nhớ của trình duyệt.
focusManager.setEventListener((notify) => {
  const resume = () => {
    if (!document.hidden) notify();
  };
  window.addEventListener('pageshow', resume);
  window.addEventListener('focus', resume);
  document.addEventListener('visibilitychange', resume);
  return () => {
    window.removeEventListener('pageshow', resume);
    window.removeEventListener('focus', resume);
    document.removeEventListener('visibilitychange', resume);
  };
});

const queryClient = createQueryClient();

function RequireAuth({ children, superAdmin = false }: { children: ReactNode; superAdmin?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock />;
  if (!user) return <Navigate to="/login" replace />;
  const isSuper = user.role === 'super_admin';
  if (superAdmin !== isSuper) return <Navigate to={isSuper ? '/admin' : '/'} replace />;
  if (user.homePending) return <HomePage setup />;
  return <Fragment key={accessScope(user)}>{children}</Fragment>;
}

function OwnerRoutes() {
  const { user } = useAuth();
  return user?.role === 'owner' ? <Outlet /> : <Navigate to="/" replace />;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="availability" element={<AvailabilityPage />} />
        <Route path="bookings" element={<BookingsPage />} />
        <Route path="guests" element={<GuestsPage />} />
        <Route path="leases" element={<LeasesPage />} />
        <Route element={<OwnerRoutes />}>
          <Route path="home" element={<HomePage />} />
          <Route path="bookings/deleted" element={<DeletedBookingsPage />} />
          <Route path="channels" element={<ChannelsPage />} />
          <Route path="users" element={<UsersPage />} />
        </Route>
        <Route path="properties" element={<PropertiesPage />} />
        <Route path="properties/:id" element={<PropertyDetailPage />} />
        <Route path="rooms/:id" element={<RoomDetailPage />} />
        <Route path="reports" element={<ReportsPage />} />
      </Route>
      <Route
        path="/admin"
        element={
          <RequireAuth superAdmin>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<AdminOverviewPage />} />
        <Route path="tenants" element={<AdminTenantsPage />} />
        <Route path="tenants/:id" element={<AdminTenantDetailPage />} />
        <Route path="plans" element={<AdminPlansPage />} />
        <Route path="users" element={<AdminUsersPage />} />
        <Route path="channels" element={<AdminChannelsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <TooltipProvider>
            <InstallAppProvider>
              <App />
            </InstallAppProvider>
            <Toaster theme="light" position="top-center" richColors />
          </TooltipProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
markAppStarted();
