import { Layout, Menu, Dropdown, Button, Space, Badge, Typography } from 'antd';
import {
  AppstoreOutlined,
  DashboardOutlined,
  FileTextOutlined,
  GlobalOutlined,
  LogoutOutlined,
  ShoppingCartOutlined,
  CustomerServiceOutlined,
  ShareAltOutlined,
  UserOutlined,
  CloudServerOutlined,
} from '@ant-design/icons';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../stores/auth';

const { Header, Sider, Content } = Layout;

export default function ClientLayout() {
  const { t, i18n } = useTranslation();
  const loc = useLocation();
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const items = [
    { key: '/dashboard', icon: <DashboardOutlined />, label: <Link to="/dashboard">{t('dashboard')}</Link> },
    { key: '/store', icon: <ShoppingCartOutlined />, label: <Link to="/store">{t('store')}</Link> },
    { key: '/services', icon: <CloudServerOutlined />, label: <Link to="/services">{t('services')}</Link> },
    { key: '/invoices', icon: <FileTextOutlined />, label: <Link to="/invoices">{t('invoices')}</Link> },
    { key: '/orders', icon: <AppstoreOutlined />, label: <Link to="/orders">{t('orders')}</Link> },
    { key: '/tickets', icon: <CustomerServiceOutlined />, label: <Link to="/tickets">{t('tickets')}</Link> },
    { key: '/affiliate', icon: <ShareAltOutlined />, label: <Link to="/affiliate">{t('affiliate')}</Link> },
    { key: '/account', icon: <UserOutlined />, label: <Link to="/account">{t('account')}</Link> },
  ];
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider breakpoint="lg" collapsedWidth={64} theme="dark">
        <div style={{ color: '#fff', padding: 16, fontWeight: 700, fontSize: 16 }}>
          <Link to="/dashboard" style={{ color: '#fff' }}>{t('brand')}</Link>
        </div>
        <Menu theme="dark" mode="inline" selectedKeys={[loc.pathname]} items={items} />
      </Sider>
      <Layout>
        <Header style={{ background: '#fff', display: 'flex', justifyContent: 'flex-end', gap: 16 }}>
          <Space>
            <Typography.Text type="secondary">{t('balance')}</Typography.Text>
            <Badge color="blue" text={`${user?.balance || '0.00'} ${user?.currency || 'CNY'}`} />
            <Button
              icon={<GlobalOutlined />}
              onClick={() => {
                const next = i18n.language.startsWith('zh') ? 'en-US' : 'zh-CN';
                i18n.changeLanguage(next);
                localStorage.setItem('cw-lang', next);
              }}
            >
              {i18n.language.startsWith('zh') ? 'EN' : '中'}
            </Button>
            {user?.type === 'STAFF' && (
              <Button type="link" onClick={() => nav('/admin')}>{t('admin')}</Button>
            )}
            <Dropdown
              menu={{
                items: [
                  { key: 'acc', label: <Link to="/account">{t('account')}</Link> },
                  {
                    key: 'out',
                    icon: <LogoutOutlined />,
                    label: t('logout'),
                    onClick: () => {
                      logout();
                      nav('/login');
                    },
                  },
                ],
              }}
            >
              <Button type="text">{user?.displayName || user?.email}</Button>
            </Dropdown>
          </Space>
        </Header>
        <Content style={{ margin: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
