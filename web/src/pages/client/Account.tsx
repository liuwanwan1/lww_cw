import { useQuery } from '@tanstack/react-query';
import { Button, Card, Form, Input, Modal, Radio, Tabs, Table, message } from 'antd';
import { api, errMsg } from '../../api/client';
import { useAuth } from '../../stores/auth';

export default function AccountPage() {
  const user = useAuth((s) => s.user);
  const me = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/me')).data });
  const ledger = useQuery({ queryKey: ['ledger'], queryFn: async () => (await api.get('/me/ledger')).data });
  const kyc = useQuery({ queryKey: ['kyc'], queryFn: async () => (await api.get('/me/kyc')).data });
  return (
    <Tabs
      items={[
        {
          key: 'profile',
          label: '资料',
          children: (
            <Card>
              <Form
                initialValues={{ contactName: me.data?.client?.contactName, companyName: me.data?.client?.companyName }}
                onFinish={async (v) => {
                  await api.patch('/me', v);
                  message.success('已保存');
                }}
              >
                <Form.Item name="contactName" label="联系人">
                  <Input />
                </Form.Item>
                <Form.Item name="companyName" label="公司">
                  <Input />
                </Form.Item>
                <Button htmlType="submit" type="primary">
                  保存
                </Button>
              </Form>
              <p className="mt-4">客户编号 {user?.clientNo} · 实名 {user?.kycStatus}</p>
            </Card>
          ),
        },
        {
          key: 'ledger',
          label: '账务流水',
          children: (
            <Table
              rowKey="id"
              dataSource={ledger.data?.items || []}
              columns={[
                { title: '类型', dataIndex: 'type' },
                { title: '方向', dataIndex: 'direction' },
                { title: '金额', dataIndex: 'amount' },
                { title: '余额', dataIndex: 'balanceAfter' },
                { title: '说明', dataIndex: 'description' },
                { title: '时间', dataIndex: 'createdAt' },
              ]}
            />
          ),
        },
        {
          key: 'kyc',
          label: '实名认证',
          children: (
            <Card>
              <p>当前状态：{kyc.data?.status || user?.kycStatus}</p>
              <Form
                layout="vertical"
                onFinish={async (v) => {
                  try {
                    await api.post('/me/kyc', v);
                    message.success('已提交');
                  } catch (e) {
                    message.error(errMsg(e));
                  }
                }}
              >
                <Form.Item name="type" label="类型" initialValue="PERSONAL">
                  <Radio.Group
                    options={[
                      { value: 'PERSONAL', label: '个人' },
                      { value: 'ENTERPRISE', label: '企业' },
                    ]}
                  />
                </Form.Item>
                <Form.Item name="realName" label="姓名">
                  <Input />
                </Form.Item>
                <Form.Item name="idType" label="证件类型" initialValue="ID_CARD">
                  <Input />
                </Form.Item>
                <Form.Item name="idNumber" label="证件号">
                  <Input />
                </Form.Item>
                <Form.Item name="companyName" label="企业名称">
                  <Input />
                </Form.Item>
                <Button htmlType="submit" type="primary">
                  提交认证
                </Button>
              </Form>
            </Card>
          ),
        },
        {
          key: 'security',
          label: '安全',
          children: <TotpPanel />,
        },
      ]}
    />
  );
}

function TotpPanel() {
  const setup = async () => {
    const { data } = await api.post('/auth/totp/setup');
    ModalQr(data.qr, data.secret);
  };
  return (
    <Card>
      <Button onClick={setup}>绑定 TOTP</Button>
      <Form
        className="mt-4"
        onFinish={async (v) => {
          await api.post('/auth/totp/enable', v);
          message.success('已启用双因素');
        }}
      >
        <Form.Item name="code" label="验证码">
          <Input />
        </Form.Item>
        <Button htmlType="submit">启用</Button>
      </Form>
    </Card>
  );
}

function ModalQr(qr: string, secret: string) {
  Modal.info({
    title: '扫描二维码',
    content: (
      <div>
        <img src={qr} alt="otp" />
        <p>{secret}</p>
      </div>
    ),
  });
}
