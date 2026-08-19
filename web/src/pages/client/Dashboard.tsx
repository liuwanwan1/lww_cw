import { useQuery } from '@tanstack/react-query';
import { Card, Col, Row, Statistic, Table, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../stores/auth';
import { useTranslation } from 'react-i18next';

export default function ClientDashboard() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const services = useQuery({ queryKey: ['svc'], queryFn: async () => (await api.get('/client/services')).data });
  const invoices = useQuery({ queryKey: ['inv'], queryFn: async () => (await api.get('/client/invoices')).data });
  const tickets = useQuery({ queryKey: ['tix'], queryFn: async () => (await api.get('/client/tickets')).data });
  const unpaid = (invoices.data?.items || []).filter((i: { status: string }) => i.status === 'UNPAID');
  return (
    <div>
      <Typography.Title level={3}>
        {t('welcome')}，{user?.displayName || user?.email}
      </Typography.Title>
      <Row gutter={16}>
        <Col span={6}>
          <Card>
            <Statistic title={t('balance')} value={user?.balance || '0'} suffix={user?.currency} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title={t('services')} value={services.data?.total || 0} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="待付款账单" value={unpaid.length} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="未关闭工单" value={tickets.data?.total || 0} />
          </Card>
        </Col>
      </Row>
      <Card title="待付款账单" className="mt-4">
        <Table
          rowKey="id"
          dataSource={unpaid}
          pagination={false}
          columns={[
            { title: '编号', dataIndex: 'invoiceNo', render: (v, r: any) => <Link to={`/invoices/${r.id}`}>{v}</Link> },
            { title: '金额', dataIndex: 'total' },
            { title: '到期', dataIndex: 'dueDate' },
          ]}
        />
      </Card>
    </div>
  );
}
