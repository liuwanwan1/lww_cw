import { Layout, Menu, Button, Space } from 'antd';
import {
  DashboardOutlined,
  ShoppingOutlined,
  FileTextOutlined,
  TeamOutlined,
  CloudServerOutlined,
  SettingOutlined,
  AuditOutlined,
  BarChartOutlined,
  CustomerServiceOutlined,
  ShareAltOutlined,
  SafetyCertificateOutlined,
  ClockCircleOutlined,
  DatabaseOutlined,
} from '@ant-design/icons';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../stores/auth';

const { Header, Sider, Content } = Layout;

export default function AdminLayout() {
  const { t } = useTranslation();
  const loc = useLocation();
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const items = [
    { key: '/admin', icon: <DashboardOutlined />, label: <Link to="/admin">总览</Link> },
    { key: '/admin/products', icon: <ShoppingOutlined />, label: <Link to="/admin/products">{t('products')}</Link> },
    { key: '/admin/orders', icon: <FileTextOutlined />, label: <Link to="/admin/orders">{t('orders')}</Link> },
    { key: '/admin/invoices', icon: <FileTextOutlined />, label: <Link to="/admin/invoices">{t('invoices')}</Link> },
    { key: '/admin/clients', icon: <TeamOutlined />, label: <Link to="/admin/clients">{t('clients')}</Link> },
    { key: '/admin/services', icon: <CloudServerOutlined />, label: <Link to="/admin/services">{t('services')}</Link> },
    { key: '/admin/tickets', icon: <CustomerServiceOutlined />, label: <Link to="/admin/tickets">{t('tickets')}</Link> },
    { key: '/admin/affiliates', icon: <ShareAltOutlined />, label: <Link to="/admin/affiliates">{t('affiliate')}</Link> },
    { key: '/admin/reports', icon: <BarChartOutlined />, label: <Link to="/admin/reports">{t('reports')}</Link> },
    { key: '/admin/servers', icon: <DatabaseOutlined />, label: <Link to="/admin/servers">{t('servers')}</Link> },
    { key: '/admin/cron', icon: <ClockCircleOutlined />, label: <Link to="/admin/cron">{t('cron')}</Link> },
    { key: '/admin/kyc', icon: <SafetyCertificateOutlined />, label: <Link to="/admin/kyc">实名审核</Link> },
    { key: '/admin/staff', icon: <SafetyCertificateOutlined />, label: <Link to="/admin/staff">{t('staff')}</Link> },
    { key: '/admin/audit', icon: <AuditOutlined />, label: <Link to="/admin/audit">{t('audit')}</Link> },
    { key: '/admin/settings', icon: <SettingOutlined />, label: <Link to="/admin/settings">{t('settings')}</Link> },
  ];
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={220} theme="dark">
        <div style={{ color: '#fff', padding: 16, fontWeight: 700 }}>CloudWing Admin</div>
        <Menu theme="dark" mode="inline" selectedKeys={[loc.pathname]} items={items} />
      </Sider>
      <Layout>
        <Header style={{ background: '#fff', display: 'flex', justifyContent: 'flex-end' }}>
          <Space>
            <Button onClick={() => nav('/dashboard')}>客户中心</Button>
            <span>{user?.email}</span>
            <Button
              onClick={() => {
                logout();
                nav('/login');
              }}
            >
              {t('logout')}
            </Button>
          </Space>
        </Header>
        <Content style={{ margin: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
