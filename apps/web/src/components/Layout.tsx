import { ROLE_LABELS } from '@mestay/shared';
import {
  BarChart3,
  Building2,
  CalendarDays,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Radio,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth, useUser } from '@/lib/auth';
import { cn } from '@/lib/cn';

export function Layout() {
  const user = useUser();
  const { logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const nav =
    user.role === 'super_admin'
      ? [
          { to: '/admin/tenants', label: 'Khách hàng', icon: ShieldCheck },
          { to: '/admin/channels', label: 'Kênh bán', icon: Radio },
        ]
      : [
          { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
          { to: '/calendar', label: 'Lịch phòng', icon: CalendarDays },
          { to: '/bookings', label: 'Booking', icon: ListChecks, end: true },
          { to: '/properties', label: 'Tòa & phòng', icon: Building2 },
          { to: '/reports', label: 'Báo cáo', icon: BarChart3 },
          ...(user.role === 'owner'
            ? [
                { to: '/users', label: 'Nhân viên', icon: Users },
                { to: '/channels', label: 'Kênh bán', icon: Radio },
                { to: '/bookings/deleted', label: 'Booking đã xóa', icon: Trash2 },
              ]
            : []),
        ];

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2 px-5">
        <img src="/favicon.svg" alt="" className="size-7" />
        <div className="leading-tight">
          <div className="text-sm font-semibold text-white">MeStay</div>
          <div className="text-xs text-slate-400">{user.tenantName ?? 'Quản trị hệ thống'}</div>
        </div>
      </div>
      <nav className="mt-2 flex-1 space-y-0.5 px-3">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={'end' in item ? item.end : false}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white',
              )
            }
          >
            <item.icon className="size-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="px-3 py-2">
          <div className="truncate text-sm font-medium text-white">{user.fullName}</div>
          <div className="text-xs text-slate-400">{ROLE_LABELS[user.role]}</div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white"
        >
          <LogOut className="size-4" /> Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-60 shrink-0 bg-slate-900 lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-900">
            <button
              type="button"
              className="absolute top-3 right-3 rounded p-1 text-slate-400 hover:text-white"
              onClick={() => setMobileOpen(false)}
              aria-label="Đóng menu"
            >
              <X className="size-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:hidden">
          <button type="button" onClick={() => setMobileOpen(true)} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" aria-label="Mở menu">
            <Menu className="size-5" />
          </button>
          <span className="text-sm font-semibold">MeStay</span>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
