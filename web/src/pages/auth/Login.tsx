import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Form, Input, Typography, message } from 'antd';
import { useTranslation } from 'react-i18next';
import { api, errMsg } from '../../api/client';
import { useAuth } from '../../stores/auth';

export default function LoginPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const setTokens = useAuth((s) => s.setTokens);
  const [totp, setTotp] = useState(false);
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(180deg,#0b3d91,#1677ff)' }}>
      <Card style={{ width: 420 }} title={t('brand')}>
        <Typography.Paragraph type="secondary">{t('welcome')}</Typography.Paragraph>
        <Form
          layout="vertical"
          onFinish={async (v) => {
            try {
              const { data } = await api.post('/auth/login', v);
              if (data.totpRequired) {
                setTotp(true);
                message.info('请输入 TOTP 验证码');
                return;
              }
              setTokens(data.accessToken, data.refreshToken, data.user);
              nav(data.user.type === 'STAFF' ? '/admin' : '/dashboard');
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          <Form.Item name="email" label={t('email')} rules={[{ required: true, type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label={t('password')} rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
          {totp && (
            <Form.Item name="totp" label="TOTP">
              <Input />
            </Form.Item>
          )}
          <Button type="primary" htmlType="submit" block>
            {t('login')}
          </Button>
          <div className="mt-3 flex justify-between">
            <Link to="/register">{t('register')}</Link>
            <Link to="/forgot-password">忘记密码</Link>
          </div>
        </Form>
      </Card>
    </div>
  );
}
