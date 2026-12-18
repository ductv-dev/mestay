import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from '@/components/Layout';
import { InstallAppProvider } from '@/components/common/install-app';
import { LoadingBlock } from '@/components/common/page';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider, useAuth } from '@/lib/auth';
import { createQueryClient } from '@/lib/query-client';
import { AdminTenantsPage } from '@/pages/AdminTenantsPage';
import { BookingsPage } from '@/pages/BookingsPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { AdminChannelsPage, ChannelsPage } from '@/pages/ChannelsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DeletedBookingsPage } from '@/pages/DeletedBookingsPage';
import { LoginPage } from '@/pages/LoginPage';
import { PropertiesPage } from '@/pages/PropertiesPage';
import { PropertyDetailPage } from '@/pages/PropertyDetailPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { RoomDetailPage } from '@/pages/RoomDetailPage';
import { UsersPage } from '@/pages/UsersPage';
import './index.css';

const queryClient = createQueryClient();

function RequireAuth({ children, superAdmin = false }: { children: ReactNode; superAdmin?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock />;
  if (!user) return <Navigate to="/login" replace />;
  const isSuper = user.role === 'super_admin';
  if (superAdmin !== isSuper) return <Navigate to={isSuper ? '/admin/tenants' : '/'} replace />;
  return <>{children}</>;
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
        <Route path="bookings" element={<BookingsPage />} />
        <Route path="bookings/deleted" element={<DeletedBookingsPage />} />
        <Route path="channels" element={<ChannelsPage />} />
        <Route path="properties" element={<PropertiesPage />} />
        <Route path="properties/:id" element={<PropertyDetailPage />} />
        <Route path="rooms/:id" element={<RoomDetailPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="users" element={<UsersPage />} />
      </Route>
      <Route
        path="/admin"
        element={
          <RequireAuth superAdmin>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="tenants" element={<AdminTenantsPage />} />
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
