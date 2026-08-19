import { useSearchParams, useNavigate } from 'react-router-dom';
import { Button, Card, Form, Input, Result, message } from 'antd';
import { api, errMsg } from '../../api/client';

export function ForgotPage() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Card title="重置密码" style={{ width: 420 }}>
        <Form
          onFinish={async (v) => {
            try {
              await api.post('/auth/forgot-password', v);
              message.success('若邮箱存在，已发送重置邮件');
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          <Form.Item name="email" rules={[{ required: true, type: 'email' }]}>
            <Input placeholder="邮箱" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            发送
          </Button>
        </Form>
      </Card>
    </div>
  );
}

export function ResetPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Card title="设置新密码" style={{ width: 420 }}>
        <Form
          initialValues={{ token: sp.get('token') }}
          onFinish={async (v) => {
            try {
              await api.post('/auth/reset-password', v);
              message.success('密码已重置');
              nav('/login');
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          <Form.Item name="token" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="password" rules={[{ required: true, min: 8 }]}>
            <Input.Password placeholder="新密码" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            提交
          </Button>
        </Form>
      </Card>
    </div>
  );
}

export function VerifyEmailPage() {
  const [sp] = useSearchParams();
  const token = sp.get('token');
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Card>
        <Button
          type="primary"
          onClick={async () => {
            try {
              await api.post('/auth/verify-email', { token });
              message.success('邮箱已验证');
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          验证邮箱
        </Button>
        <Result status="info" title="邮箱验证" />
      </Card>
    </div>
  );
}
