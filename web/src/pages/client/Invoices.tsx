import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Modal, Select, Space, Table, Tag, message } from 'antd';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errMsg } from '../../api/client';
import { useState } from 'react';

export default function InvoicesPage() {
  const { data } = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => (await api.get('/client/invoices')).data,
  });
  return (
    <Card title="账单中心">
      <Table
        rowKey="id"
        dataSource={data?.items || []}
        columns={[
          { title: '编号', dataIndex: 'invoiceNo', render: (v, r: any) => <Link to={`/invoices/${r.id}`}>{v}</Link> },
          { title: '状态', dataIndex: 'status', render: (v) => <Tag color={v === 'PAID' ? 'green' : 'orange'}>{v}</Tag> },
          { title: '金额', dataIndex: 'total' },
          { title: '到期', dataIndex: 'dueDate' },
        ]}
      />
    </Card>
  );
}

export function InvoiceDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [gw, setGw] = useState('balance');
  const { data } = useQuery({
    queryKey: ['invoice', id],
    queryFn: async () => (await api.get(`/client/invoices/${id}`)).data,
  });
  const gws = useQuery({ queryKey: ['gws'], queryFn: async () => (await api.get('/client/gateways')).data });
  const pay = useMutation({
    mutationFn: async () => (await api.post(`/client/invoices/${id}/pay`, { gateway: gw })).data,
    onSuccess: async (res) => {
      if (res.alreadyPaid || res.gateway === 'balance') {
        message.success('支付成功');
        qc.invalidateQueries();
        return;
      }
      if (res.charge?.payUrl && gw === 'mock') {
        nav(`/pay/mock?invoiceId=${id}&paymentId=${res.payment?.id}&amount=${data.total}`);
        return;
      }
      if (res.charge?.payUrl) window.location.href = res.charge.payUrl;
      else message.info(JSON.stringify(res.charge));
    },
    onError: (e) => message.error(errMsg(e)),
  });
  if (!data) return null;
  return (
    <Card
      title={`账单 ${data.invoiceNo}`}
      extra={
        <a href={`/api/v1/client/invoices/${id}/pdf`} target="_blank" rel="noreferrer">
          下载 PDF
        </a>
      }
    >
      <p>状态 {data.status}</p>
      <p>应付 {data.total} {data.currency}（已付 {data.amountPaid}）</p>
      <Table
        pagination={false}
        dataSource={data.items}
        rowKey="id"
        columns={[
          { title: '项目', dataIndex: 'description' },
          { title: '金额', dataIndex: 'amount' },
        ]}
      />
      {data.status === 'UNPAID' && (
        <Space className="mt-4">
          <Select
            style={{ width: 200 }}
            value={gw}
            onChange={setGw}
            options={(gws.data || []).map((g: { name: string; displayName: string }) => ({
              value: g.name,
              label: g.displayName,
            }))}
          />
          <Button type="primary" loading={pay.isPending} onClick={() => pay.mutate()}>
            支付
          </Button>
        </Space>
      )}
    </Card>
  );
}

export function MockPayPage() {
  const sp = new URLSearchParams(location.search);
  const invoiceId = sp.get('invoiceId')!;
  const nav = useNavigate();
  return (
    <Card title="演示支付网关">
      <p>账单 {invoiceId}</p>
      <p>金额 {sp.get('amount')}</p>
      <Button
        type="primary"
        onClick={async () => {
          try {
            await api.post('/client/payments/mock/confirm', { invoiceId });
            message.success('支付成功，正在开通');
            nav(`/invoices/${invoiceId}`);
          } catch (e) {
            message.error(errMsg(e));
          }
        }}
      >
        确认付款
      </Button>
    </Card>
  );
}
