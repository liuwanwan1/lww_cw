import { useQuery } from '@tanstack/react-query';
import { Card, Col, Row, Statistic, Table } from 'antd';
import ReactECharts from 'echarts-for-react';
import { api } from '../../api/client';

export default function AdminDashboard() {
  const { data } = useQuery({
    queryKey: ['dash'],
    queryFn: async () => (await api.get('/admin/dashboard')).data,
  });
  if (!data) return null;
  return (
    <div>
      <Row gutter={16}>
        <Col span={6}>
          <Card>
            <Statistic title="营收" value={data.revenue} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="新增客户" value={data.clientsNew} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="续费率" value={(data.renewalRate * 100).toFixed(1)} suffix="%" />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="开通异常" value={data.provisionFailed} />
          </Card>
        </Col>
      </Row>
      <Card title="收入趋势" className="mt-4">
        <ReactECharts
          style={{ height: 320 }}
          option={{
            tooltip: { trigger: 'axis' },
            xAxis: { type: 'category', data: (data.revenueByDay || []).map((d: { date: string }) => d.date) },
            yAxis: { type: 'value' },
            series: [
              {
                type: 'line',
                smooth: true,
                data: (data.revenueByDay || []).map((d: { amount: string }) => Number(d.amount)),
              },
            ],
          }}
        />
      </Card>
      <Card title="订单状态" className="mt-4">
        <Table
          pagination={false}
          rowKey="status"
          dataSource={data.orders || []}
          columns={[
            { title: '状态', dataIndex: 'status' },
            { title: '数量', dataIndex: '_count' },
          ]}
        />
      </Card>
    </div>
  );
}
