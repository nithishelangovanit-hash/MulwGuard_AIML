import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Cpu,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  RotateCcw,
  SearchCheck,
  Settings,
  Shield,
  Store,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Intelligence',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
      { to: '/graph', label: 'Graph Intelligence', icon: GitBranch },
      { to: '/smurfing', label: 'Smurfing Detection', icon: Activity },
      { to: '/merchants', label: 'Merchant Intelligence', icon: Store },
    ],
  },
  {
    heading: 'Investigation',
    items: [
      { to: '/accounts', label: 'Account Investigation', icon: SearchCheck },
      { to: '/alerts', label: 'Alert Management', icon: AlertTriangle },
      { to: '/reports', label: 'Reports', icon: FileText },
    ],
  },
  {
    heading: 'Platform',
    items: [
      { to: '/models', label: 'ML Model Performance', icon: Cpu },
      { to: '/demo-simulation', label: 'Project Blue Demo', icon: PlayCircle },
      { to: '/admin', label: 'Administration', icon: Settings, adminOnly: true },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard Overview',
  '/transactions': 'Transaction Intelligence',
  '/graph': 'Graph Intelligence',
  '/smurfing': 'Smurfing Detection',
  '/merchants': 'Merchant Intelligence',
  '/accounts': 'Account Investigation',
  '/alerts': 'Alert Management',
  '/reports': 'Analytical Reports',
  '/models': 'ML Model Performance',
  '/demo-simulation': 'Project Blue Network Simulation',
  '/admin': 'Administration',
};

export function Layout() {
  const { user, logout, resetDemo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetDemo();
    } finally {
      setResetting(false);
    }
  };

  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'Intelligence Workspace';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1626] border-r border-[#1F334D] w-64">
      <Link to="/dashboard" className="flex items-center gap-3 px-5 h-16 border-b border-[#1F334D] shrink-0">
        <div className="w-8 h-8 rounded-md bg-[#06B6D4]/15 border border-[#06B6D4]/50 flex items-center justify-center">
          <Shield className="w-4.5 h-4.5 text-[#22D3EE]" />
        </div>
        <div>
          <div className="font-display font-bold text-base tracking-wide text-[#E6EEF8] leading-none">
            MULEGUARD
          </div>
          <div className="text-[11px] text-[#6E85A1] mt-1 leading-none">Financial Crime Intelligence</div>
        </div>
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => !item.adminOnly || user?.role === 'admin');
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.heading}>
              <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6E85A1]">
                {group.heading}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-[#06B6D4]/12 text-[#22D3EE] border border-[#06B6D4]/30'
                            : 'text-[#9BB0C9] hover:text-[#E6EEF8] hover:bg-[#101D2E] border border-transparent'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#1F334D] bg-[#07111F]/60">
        <div className="text-xs font-medium text-[#E6EEF8] truncate">{user?.name}</div>
        <div className="text-[11px] text-[#6E85A1] mt-0.5 truncate">
          {user?.role === 'admin' ? 'Administrator' : 'Financial Analyst'} · Simulated Demo
        </div>
        <div className="flex items-center gap-2 mt-3">
          <button
            onClick={handleReset}
            disabled={resetting}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#E6EEF8] hover:border-[#2C4666] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            Reset Demo
          </button>
          <button
            onClick={handleLogout}
            className="inline-flex items-center justify-center p-1.5 rounded-md border border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#F87171] hover:border-[#EF4444]/40 transition-colors cursor-pointer"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#07111F] text-[#E6EEF8] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-[#040B14]/75" onClick={() => setDrawerOpen(false)}>
          <div className="relative h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
            <button
              onClick={() => setDrawerOpen(false)}
              className="absolute top-4 right-3 p-1.5 text-[#9BB0C9] hover:text-[#E6EEF8] cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-[#07111F]/92 backdrop-blur-sm border-b border-[#1F334D] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-[#9BB0C9] hover:text-[#E6EEF8] cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-[13px] text-[#6E85A1] flex items-center gap-2 truncate">
              <span className="hidden sm:inline">MULEGUARD</span>
              <span className="hidden sm:inline">/</span>
              <span className="text-[#E6EEF8] font-medium truncate">{pageTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-[#FBBF24] font-medium whitespace-nowrap">
              Simulated Demo Environment
            </span>
            <Link
              to="/demo-simulation"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[#06B6D4]/40 bg-[#06B6D4]/10 text-[#22D3EE] hover:bg-[#06B6D4]/20 transition-colors whitespace-nowrap"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Project Blue
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
