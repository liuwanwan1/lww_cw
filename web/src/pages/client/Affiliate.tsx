import { useQuery } from '@tanstack/react-query';
import { Button, Card, Form, Input, Statistic, Table, Typography, message } from 'antd';
import { api, errMsg } from '../../api/client';

export default function AffiliatePage() {
  const { data, refetch } = useQuery({
    queryKey: ['aff'],
    queryFn: async () => (await api.get('/client/affiliate')).data,
  });
  if (!data) return null;
  const link = `${window.location.origin}/r/${data.code}`;
  return (
    <div>
      <Typography.Title level={3}>推广返利</Typography.Title>
      <Card>
        <Statistic title="可提现佣金" value={data.balance} />
        <p>推广码 {data.code}</p>
        <p>
          推广链接 <Typography.Text copyable>{link}</Typography.Text>
        </p>
        <p>
          访问 {data.visitors} · 注册 {data.signups} · 累计 {data.totalEarned} · 比例 {data.commissionRate}%
        </p>
        <Form
          layout="inline"
          onFinish={async (v) => {
            try {
              await api.post('/client/affiliate/withdraw', v);
              message.success('已提交提现');
              refetch();
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          <Form.Item name="amount" rules={[{ required: true }]}>
            <Input placeholder="金额" />
          </Form.Item>
          <Form.Item name="method" initialValue="balance">
            <Input />
          </Form.Item>
          <Form.Item name="account" initialValue="wallet">
            <Input />
          </Form.Item>
          <Button htmlType="submit">申请提现</Button>
        </Form>
      </Card>
      <Card title="佣金" className="mt-4">
        <Table rowKey="id" dataSource={data.commissions || []} columns={[{ title: '金额', dataIndex: 'amount' }, { title: '状态', dataIndex: 'status' }]} />
      </Card>
    </div>
  );
}
