import React, { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { AccountDetailPage } from './pages/AccountDetailPage';
import { DepositPage } from './pages/DepositPage';
import { OrderHistoryPage } from './pages/OrderHistoryPage';
import { CashflowPage } from './pages/CashflowPage';
import { ProfilePage } from './pages/ProfilePage';
import {
  AffiliatePage,
  ItemOrdersPage,
  RewardWithdrawPage,
  ServiceOrdersPage,
} from './pages/ServicesPages';
import { NewsPage } from './pages/NewsPage';
import { AdminPage } from './pages/AdminPage';
import { CtvPage } from './pages/CtvPage';

function StorefrontRoutes() {
  const { user } = useApp();
  const location = useLocation();
  const lastVisitRef = useRef<{ path: string; ts: number }>({ path: '', ts: 0 });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (user?.role === 'admin' || user?.role === 'ctv') return;
    const now = Date.now();
    if (lastVisitRef.current.path === location.pathname && now - lastVisitRef.current.ts < 1500) {
      return;
    }
    lastVisitRef.current = { path: location.pathname, ts: now };
    fetch('/api/store/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: location.pathname }),
      keepalive: true,
    }).catch(() => {});
  }, [location.pathname, user?.role]);

  // Role enforcement: Admin only accesses /admin, CTV only accesses /ctv
  if (user?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }
  if (user?.role === 'ctv') {
    return <Navigate to="/ctv" replace />;
  }

  return (
    <Layout>
      <div key={location.pathname} className="page-enter">
        <Routes>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route path="/home" element={<HomePage />} />
          <Route path="/tai-khoan/:slug" element={<ProductDetailPage />} />
          <Route path="/tai-khoan/:slug/:accountId" element={<AccountDetailPage />} />
          <Route path="/lich-su-mua" element={<OrderHistoryPage />} />
          <Route path="/lich-su-mua/loai-1" element={<Navigate to="/lich-su-mua" replace />} />
          <Route path="/lich-su-mua/loai-2" element={<Navigate to="/lich-su-mua" replace />} />
          <Route path="/dich-vu/tiep-thi-lien-ket" element={<AffiliatePage />} />
          <Route path="/dich-vu/don-hang-dich-vu" element={<ServiceOrdersPage />} />
          <Route path="/dich-vu/don-hang-vat-pham" element={<ItemOrdersPage mode="orders" />} />
          <Route path="/dich-vu/lich-su-vat-pham" element={<ItemOrdersPage mode="logs" />} />
          <Route path="/dich-vu/rut-thuong-cu" element={<RewardWithdrawPage pool="old_warehouse" />} />
          <Route path="/dich-vu/rut-thuong-tro-choi" element={<RewardWithdrawPage pool="game_reward" />} />
          <Route path="/ho-so" element={<ProfilePage />} />
          <Route path="/nap-tien" element={<DepositPage />} />
          <Route path="/dong-tien" element={<CashflowPage />} />
          <Route path="/tin-tuc" element={<NewsPage />} />
          <Route path="/tin-tuc/:id" element={<NewsPage />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </div>
    </Layout>
  );
}

function RoleGuard({
  allowedRole,
  children,
}: {
  allowedRole: 'admin' | 'ctv';
  children: React.ReactNode;
}) {
  const { user, authReady } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center text-xs font-body text-slate-500">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user || user.role !== allowedRole) {
    return <Navigate to="/home" replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route
            path="/admin"
            element={
              <RoleGuard allowedRole="admin">
                <AdminPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/*"
            element={
              <RoleGuard allowedRole="admin">
                <AdminPage />
              </RoleGuard>
            }
          />
          <Route
            path="/ctv"
            element={
              <RoleGuard allowedRole="ctv">
                <CtvPage />
              </RoleGuard>
            }
          />
          <Route
            path="/ctv/*"
            element={
              <RoleGuard allowedRole="ctv">
                <CtvPage />
              </RoleGuard>
            }
          />
          <Route path="/*" element={<StorefrontRoutes />} />
        </Routes>
      </AppProvider>
    </BrowserRouter>
  );
}

export default App;
