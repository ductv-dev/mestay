import { ROLE_LABELS } from '@mestay/shared';
import {
  BarChart3,
  Building2,
  CalendarDays,
  House,
  BookUser,
  ContactRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Package,
  Radio,
  SearchCheck,
  ShieldCheck,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useMatch } from 'react-router';
import { AppUpdate } from '@/components/common/app-update';
import { HomeLogo } from '@/components/common/image-field';
import { Spinner } from '@/components/common/page';
import { usePullToRefresh } from '@/components/common/sync-status';
import { InstallAppButton } from '@/components/common/install-app';
import { SubscriptionBanner } from '@/components/common/subscription';
import { SupportBanner } from '@/components/common/support-banner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth, useUser } from '@/lib/auth';
import { useProperties } from '@/lib/queries';
import { anyFeature } from '@/lib/rental';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** Hiện ở thanh điều hướng dưới đáy trên điện thoại. */
  mobileTab?: boolean;
}

export function Layout() {
  const user = useUser();
  const { logout } = useAuth();
  const refresh = usePullToRefresh();
  const isCalendar = !!useMatch('/calendar');
  const [menuOpen, setMenuOpen] = useState(false);
  // Ẩn mục của hình thức thuê không tòa nào (trong phạm vi được xem) bật.
  const { data: properties } = useProperties(user.role !== 'super_admin');
  const daily = anyFeature(properties, 'daily');
  const monthly = anyFeature(properties, 'monthly');

  const nav: NavItem[] =
    user.role === 'super_admin'
      ? [
          { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard, end: true, mobileTab: true },
          { to: '/admin/tenants', label: 'Khách hàng', icon: ShieldCheck, mobileTab: true },
          { to: '/admin/plans', label: 'Gói dịch vụ', icon: Package, mobileTab: true },
          { to: '/admin/users', label: 'Người dùng', icon: Users, mobileTab: true },
          { to: '/admin/channels', label: 'Kênh bán', icon: Radio },
        ]
      : [
          { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true, mobileTab: true },
          { to: '/calendar', label: 'Lịch phòng', icon: CalendarDays, mobileTab: true },
          { to: '/availability', label: 'Tìm phòng trống', icon: SearchCheck },
          ...(daily ? [{ to: '/bookings', label: 'Booking', icon: ListChecks, end: true, mobileTab: true }] : []),
          ...(monthly ? [{ to: '/leases', label: 'Thuê tháng', icon: House, mobileTab: true }] : []),
          { to: '/guests', label: 'Khách lưu trú', icon: BookUser },
          { to: '/properties', label: 'Tòa & phòng', icon: Building2 },
          { to: '/reports', label: 'Báo cáo', icon: BarChart3 },
          ...(user.role === 'owner'
            ? [
                { to: '/users', label: 'Nhân viên', icon: Users },
                { to: '/home', label: 'Hồ sơ Home', icon: ContactRound },
                ...(daily ? [{ to: '/channels', label: 'Kênh bán', icon: Radio }] : []),
                { to: '/bookings/deleted', label: 'Booking đã xóa', icon: Trash2 },
              ]
            : []),
        ];

  const brand = (
    <div className="flex min-w-0 items-center gap-2">
      <HomeLogo id={user.logoId} />
      <div className="min-w-0 leading-tight">
        <div className="text-base font-semibold">MeStay</div>
        <div className="truncate text-xs text-muted-foreground">{user.tenantName ?? 'Quản trị hệ thống'}</div>
      </div>
    </div>
  );

  const navList = (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
      {nav.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={() => setMenuOpen(false)}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors lg:py-2.5',
              isActive ? 'bg-primary/10 text-primary lg:bg-sidebar-accent lg:text-white lg:shadow-[inset_3px_0_0_#8cc7ff]' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )
          }
        >
          <item.icon className="size-4" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  const account = (
    <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="px-3 py-2">
        <div className="truncate text-sm font-medium">{user.fullName}</div>
        <div className="text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</div>
      </div>
      <InstallAppButton className="w-full justify-start gap-3 px-3 text-primary max-lg:min-h-11" />
      <Button variant="ghost" className="w-full justify-start gap-3 px-3 text-muted-foreground" onClick={logout}>
        <LogOut /> Đăng xuất
      </Button>
    </div>
  );

  const tabs = nav.filter((n) => n.mobileTab);

  return (
    <div className={cn('flex', isCalendar ? 'h-dvh' : 'h-full')}>
      {/* Máy tính: thanh bên cố định */}
      <aside className="navy-menu hidden w-60 shrink-0 flex-col border-r lg:flex">
        <div className="mb-3 flex h-17 items-center border-b px-5">{brand}</div>
        {navList}
        {account}
      </aside>

      {/* Điện thoại: menu trượt từ trái */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 gap-0 p-0">
          <SheetHeader className="border-b">
            <SheetTitle>{brand}</SheetTitle>
            <SheetDescription className="sr-only">Menu</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col pt-2">{navList}</div>
          {account}
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className={cn(
          'sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-card/95 px-2 backdrop-blur lg:hidden',
          isCalendar && 'landscape:[@media(max-height:480px)]:hidden',
        )}>
          <Button variant="ghost" size="icon-lg" onClick={() => setMenuOpen(true)} aria-label="Mở menu">
            <Menu />
          </Button>
          {brand}
        </header>
        <SupportBanner />
        <AppUpdate />
        <SubscriptionBanner />
        {refresh.refreshing && (
          <div role="status" className="flex shrink-0 items-center justify-center gap-2 py-1 text-sm text-primary">
            <Spinner className="text-primary" /> Đang làm mới…
          </div>
        )}
        <main {...refresh.handlers} className="min-w-0 flex-1 overflow-y-auto overscroll-y-contain">
          {refresh.ready && <div className="py-2 text-center text-sm text-primary">Thả để làm mới</div>}
          <div className={cn(
            'mx-auto max-w-[1600px] px-3 sm:px-6 lg:px-8',
            isCalendar ? 'h-full py-2 lg:py-4' : 'py-4 pb-24 sm:py-6 lg:pb-6',
          )}>
            <Outlet />
          </div>
        </main>

        {/* Điện thoại: thanh điều hướng dưới đáy cho các màn hay dùng */}
        <nav className={cn(
          'z-30 flex shrink-0 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden',
          !isCalendar && 'fixed inset-x-0 bottom-0',
        )}>
          {tabs.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium',
                  isActive ? 'text-primary' : 'text-muted-foreground',
                )
              }
            >
              <item.icon className="size-5" />
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground"
          >
            <Menu className="size-5" />
            Thêm
          </button>
        </nav>
      </div>
    </div>
  );
}
