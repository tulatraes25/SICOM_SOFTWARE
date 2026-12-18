import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/config/constants';
import Sidebar from './Sidebar';
import Header from './Header';

interface DashboardLayoutProps {
  children: React.ReactNode;
  role: 'admin' | 'technician' | 'supervisor' | 'responsible';
  title: string;
}

function getMobileBackLink(pathname: string, role: DashboardLayoutProps['role']) {
  const home = {
    admin: ROUTES.ADMIN_DASHBOARD,
    technician: ROUTES.TECH_DASHBOARD,
    supervisor: ROUTES.SUPERVISOR_DASHBOARD,
    responsible: ROUTES.RESPONSIBLE_DASHBOARD,
  }[role];

  if (pathname === home) return undefined;

  if (/^\/tecnico\/ascensores\/[^/]+\/mantenimiento\/nuevo\/?$/.test(pathname)) {
    return { to: '/tecnico/ascensores', label: 'Volver a buscar ascensores' };
  }
  const maintenanceEdit = pathname.match(/^(\/tecnico\/mantenimientos\/[^/]+)\/editar\/?$/);
  if (maintenanceEdit) return { to: maintenanceEdit[1], label: 'Volver al mantenimiento' };

  const sections = [
    { path: '/tecnico/mantenimientos', label: 'Volver a mis mantenimientos' },
    { path: '/tecnico/reclamos', label: 'Volver a mis reclamos' },
    { path: '/tecnico/ordenes', label: 'Volver a mis órdenes' },
    { path: '/tecnico/visitas', label: 'Volver a mis visitas' },
  ];
  const section = sections.find(({ path }) => pathname.startsWith(`${path}/`));
  if (section) return { to: section.path, label: section.label };

  return { to: home, label: 'Volver al inicio' };
}

export default function DashboardLayout({
  children,
  role,
  title,
}: DashboardLayoutProps) {
  const { profile, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(() => { setMobileMenuOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileMenuOpen]);

  return (
    <div className="flex h-dvh min-h-0 bg-gray-50">
      <Sidebar role={role} onLogout={logout} mobileOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
      <div className="min-w-0 min-h-0 flex-1 flex flex-col overflow-hidden">
        <Header
          title={title}
          onOpenMenu={() => setMobileMenuOpen(true)}
          mobileMenuOpen={mobileMenuOpen}
          backLink={getMobileBackLink(location.pathname, role)}
          userName={profile?.full_name || 'Usuario'}
          userEmail={profile?.email}
          userRole={profile?.role}
        />
        <main className="app-content min-h-0 min-w-0 flex-1 overflow-auto p-4 2xl:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
