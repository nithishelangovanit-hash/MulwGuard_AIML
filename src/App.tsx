import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { ModelPerformancePage } from './pages/ModelPerformancePage';
import { GraphIntelligencePage } from './pages/GraphIntelligencePage';
import { SmurfingPage } from './pages/SmurfingPage';
import { MerchantIntelligencePage } from './pages/MerchantIntelligencePage';
import { AccountInvestigationPage } from './pages/AccountInvestigationPage';
import { AlertsPage } from './pages/AlertsPage';
import { ReportsPage } from './pages/ReportsPage';
import { DemoSimulationPage } from './pages/DemoSimulationPage';
import { AdminPage } from './pages/AdminPage';

function ProtectedShell() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#07111F] text-[#9BB0C9] flex items-center justify-center text-sm">
        Initializing MULEGUARD workspace...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Layout />;
}

function PublicLoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/dashboard" replace />;
  return <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicLoginRoute />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/models" element={<ModelPerformancePage />} />
            <Route path="/graph" element={<GraphIntelligencePage />} />
            <Route path="/smurfing" element={<SmurfingPage />} />
            <Route path="/merchants" element={<MerchantIntelligencePage />} />
            <Route path="/accounts" element={<AccountInvestigationPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/demo-simulation" element={<DemoSimulationPage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
