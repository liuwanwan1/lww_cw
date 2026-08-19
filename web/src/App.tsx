import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './stores/auth';
import ClientLayout from './layouts/ClientLayout';
import AdminLayout from './layouts/AdminLayout';
import LoginPage from './pages/auth/Login';
import RegisterPage from './pages/auth/Register';
import { ForgotPage, ResetPage, VerifyEmailPage } from './pages/auth/Misc';
import ClientDashboard from './pages/client/Dashboard';
import StorePage from './pages/client/store/Store';
import ConfigureProduct from './pages/client/store/Configure';
import OrdersPage, { OrderDetail } from './pages/client/Orders';
import InvoicesPage, { InvoiceDetail, MockPayPage } from './pages/client/Invoices';
import ServicesPage, { ServiceDetail } from './pages/client/Services';
import TicketsPage, { NewTicket, TicketDetail } from './pages/client/Tickets';
import AffiliatePage from './pages/client/Affiliate';
import AccountPage from './pages/client/Account';
import AdminDashboard from './pages/admin/Dashboard';
import {
  AdminAffiliates,
  AdminAudit,
  AdminClients,
  AdminCron,
  AdminInvoices,
  AdminKyc,
  AdminOrders,
  AdminProducts,
  AdminReports,
  AdminServers,
  AdminServices,
  AdminSettings,
  AdminStaff,
  AdminTickets,
} from './pages/admin/Pages';
import { useEffect, type ReactElement } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from './api/client';

function Guard({ children, staff }: { children: ReactElement; staff?: boolean }) {
  const user = useAuth((s) => s.user);
  const token = useAuth((s) => s.accessToken);
  if (!token || !user) return <Navigate to="/login" replace />;
  if (staff && user.type !== 'STAFF') return <Navigate to="/dashboard" replace />;
  return children;
}

function RefPage() {
  const { code } = useParams();
  const nav = useNavigate();
  useEffect(() => {
    if (!code) return;
    localStorage.setItem('cw_aff', code);
    api.get(`/r/${code}`).finally(() => nav(`/register?aff=${code}`));
  }, [code, nav]);
  return <div style={{ padding: 48 }}>Redirecting…</div>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPage />} />
      <Route path="/reset-password" element={<ResetPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/r/:code" element={<RefPage />} />
      <Route
        path="/"
        element={
          <Guard>
            <ClientLayout />
          </Guard>
        }
      >
        <Route index element={<Navigate to="/dashboard" />} />
        <Route path="dashboard" element={<ClientDashboard />} />
        <Route path="store" element={<StorePage />} />
        <Route path="store/:id" element={<ConfigureProduct />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="invoices/:id" element={<InvoiceDetail />} />
        <Route path="pay/mock" element={<MockPayPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="services/:id" element={<ServiceDetail />} />
        <Route path="tickets" element={<TicketsPage />} />
        <Route path="tickets/new" element={<NewTicket />} />
        <Route path="tickets/:id" element={<TicketDetail />} />
        <Route path="affiliate" element={<AffiliatePage />} />
        <Route path="account" element={<AccountPage />} />
      </Route>
      <Route
        path="/admin"
        element={
          <Guard staff>
            <AdminLayout />
          </Guard>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="products" element={<AdminProducts />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="invoices" element={<AdminInvoices />} />
        <Route path="clients" element={<AdminClients />} />
        <Route path="services" element={<AdminServices />} />
        <Route path="tickets" element={<AdminTickets />} />
        <Route path="affiliates" element={<AdminAffiliates />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="servers" element={<AdminServers />} />
        <Route path="cron" element={<AdminCron />} />
        <Route path="staff" element={<AdminStaff />} />
        <Route path="audit" element={<AdminAudit />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="kyc" element={<AdminKyc />} />
      </Route>
    </Routes>
  );
}
