import { useQuery } from '@tanstack/react-query';
import { Button, Card, Table, Tag } from 'antd';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';

export default function OrdersPage() {
  const { data } = useQuery({
    queryKey: ['orders'],
    queryFn: async () => (await api.get('/client/orders')).data,
  });
  return (
    <Card title="我的订单">
      <Table
        rowKey="id"
        dataSource={data?.items || []}
        columns={[
          { title: '编号', dataIndex: 'orderNo', render: (v, r: any) => <Link to={`/orders/${r.id}`}>{v}</Link> },
          { title: '状态', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          { title: '金额', dataIndex: 'total' },
          { title: '时间', dataIndex: 'createdAt' },
        ]}
      />
    </Card>
  );
}

export function OrderDetail() {
  const id = location.pathname.split('/').pop()!;
  const { data } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => (await api.get(`/client/orders/${id}`)).data,
  });
  if (!data) return null;
  return (
    <Card title={data.orderNo}>
      <p>状态 {data.status}</p>
      <p>金额 {data.total} {data.currency}</p>
      {data.invoiceId && (
        <Link to={`/invoices/${data.invoiceId}`}>
          <Button type="primary">查看账单</Button>
        </Link>
      )}
    </Card>
  );
}
