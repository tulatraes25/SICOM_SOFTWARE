import { getInitials } from '@/lib/utils';
import { ArrowLeft, Menu } from 'lucide-react';
import { Link } from 'react-router-dom';

interface HeaderProps {
  title: string;
  onOpenMenu?: () => void;
  mobileMenuOpen?: boolean;
  backLink?: { to: string; label: string };
  userName?: string;
  userEmail?: string;
  userRole?: string;
}

export default function Header({ title, onOpenMenu, mobileMenuOpen = false, backLink, userName = 'Usuario', userEmail, userRole }: HeaderProps) {
  void userEmail; // Reserved for future tooltip
  return (
    <header className="h-14 2xl:h-16 shrink-0 bg-white border-b border-gray-200 flex items-center justify-between gap-2 px-3 sm:px-4 2xl:px-6">
      <div className="min-w-0 flex items-center gap-2">
        <button type="button" aria-label="Abrir menú" aria-expanded={mobileMenuOpen} aria-controls="sicom-sidebar" onClick={onOpenMenu} className="lg:hidden shrink-0 min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-2 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-primary"><Menu size={22} aria-hidden="true" /></button>
        {backLink && (
          <Link to={backLink.to} aria-label={backLink.label} title={backLink.label} className="lg:hidden shrink-0 min-h-11 inline-flex items-center gap-1 rounded-lg px-2 text-sm font-medium text-primary hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-primary">
            <ArrowLeft size={18} aria-hidden="true" />
            Volver
          </Link>
        )}
        <h1 className="text-lg 2xl:text-xl font-semibold text-gray-900 truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-2 2xl:gap-4 shrink-0">
        {/* User */}
        <div className="flex items-center gap-2 2xl:gap-3">
          <div className="w-8 h-8 2xl:w-9 2xl:h-9 bg-primary rounded-full flex items-center justify-center">
            <span className="text-white font-medium text-sm">
              {getInitials(userName)}
            </span>
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-medium text-gray-900 truncate max-w-[9rem] 2xl:max-w-none">{userName}</p>
            {userRole && (
              <p className="text-xs text-gray-500 capitalize">{userRole}</p>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
