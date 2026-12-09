import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import Sidebar from './Sidebar';
import Header from './Header';

interface DashboardLayoutProps {
  children: React.ReactNode;
  role: 'admin' | 'technician' | 'supervisor' | 'responsible';
  title: string;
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

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar role={role} onLogout={logout} mobileOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header
          title={title}
          onOpenMenu={() => setMobileMenuOpen(true)}
          userName={profile?.full_name || 'Usuario'}
          userEmail={profile?.email}
          userRole={profile?.role}
        />
        <main className="app-content flex-1 overflow-y-auto p-4 2xl:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
