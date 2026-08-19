import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Form, Input, message } from 'antd';
import { api, errMsg } from '../../api/client';
import { useAuth } from '../../stores/auth';
import { useTranslation } from 'react-i18next';

export default function RegisterPage() {
  const nav = useNavigate();
  const { t } = useTranslation();
  const setTokens = useAuth((s) => s.setTokens);
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100">
      <Card style={{ width: 460 }} title={t('register')}>
        <Form
          layout="vertical"
          onFinish={async (v) => {
            try {
              const { data } = await api.post('/auth/register', v);
              setTokens(data.accessToken, data.refreshToken, data.user);
              nav('/dashboard');
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          <Form.Item name="email" label={t('email')} rules={[{ required: true, type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="password"
            label={t('password')}
            rules={[{ required: true, min: 8, message: '至少 8 位且含大写字母和数字' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item name="contactName" label="联系人">
            <Input />
          </Form.Item>
          <Form.Item name="companyName" label="公司">
            <Input />
          </Form.Item>
          <Form.Item name="affiliateCode" label="推广码" initialValue={localStorage.getItem('cw_aff') || new URLSearchParams(location.search).get('aff') || ''}>
            <Input />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            {t('register')}
          </Button>
          <div className="mt-3">
            <Link to="/login">{t('login')}</Link>
          </div>
        </Form>
      </Card>
    </div>
  );
}
