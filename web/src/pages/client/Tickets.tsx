import { useQuery } from '@tanstack/react-query';
import { Button, Card, Form, Input, Select, Table, Tag } from 'antd';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errMsg } from '../../api/client';
import { message } from 'antd';

export default function TicketsPage() {
  const { data } = useQuery({
    queryKey: ['tickets'],
    queryFn: async () => (await api.get('/client/tickets')).data,
  });
  return (
    <Card title="工单" extra={<Link to="/tickets/new">新建工单</Link>}>
      <Table
        rowKey="id"
        dataSource={data?.items || []}
        columns={[
          { title: '编号', dataIndex: 'ticketNo', render: (v, r: any) => <Link to={`/tickets/${r.id}`}>{v}</Link> },
          { title: '主题', dataIndex: 'subject' },
          { title: '状态', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          { title: '部门', dataIndex: ['department', 'name'] },
        ]}
      />
    </Card>
  );
}

export function NewTicket() {
  const nav = useNavigate();
  const deps = useQuery({
    queryKey: ['deps'],
    queryFn: async () => (await api.get('/client/tickets/departments')).data,
  });
  return (
    <Card title="提交工单">
      <Form
        layout="vertical"
        onFinish={async (v) => {
          try {
            const { data } = await api.post('/client/tickets', v);
            nav(`/tickets/${data.id}`);
          } catch (e) {
            message.error(errMsg(e));
          }
        }}
      >
        <Form.Item name="departmentId" label="部门" rules={[{ required: true }]}>
          <Select options={(deps.data || []).map((d: { id: string; name: string }) => ({ value: d.id, label: d.name }))} />
        </Form.Item>
        <Form.Item name="subject" label="主题" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="message" label="内容" rules={[{ required: true }]}>
          <Input.TextArea rows={6} />
        </Form.Item>
        <Button type="primary" htmlType="submit">
          提交
        </Button>
      </Form>
    </Card>
  );
}

export function TicketDetail() {
  const { id } = useParams();
  const { data, refetch } = useQuery({
    queryKey: ['ticket', id],
    queryFn: async () => (await api.get(`/client/tickets/${id}`)).data,
  });
  if (!data) return null;
  return (
    <Card title={data.ticketNo}>
      <h3>{data.subject}</h3>
      {(data.replies || []).map((r: { id: string; isStaff: boolean; message: string; createdAt: string }) => (
        <Card key={r.id} size="small" className="mb-2" title={r.isStaff ? '客服' : '我'}>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{r.message}</pre>
        </Card>
      ))}
      <Form
        onFinish={async (v) => {
          await api.post(`/client/tickets/${id}/reply`, v);
          refetch();
        }}
      >
        <Form.Item name="message" rules={[{ required: true }]}>
          <Input.TextArea rows={4} />
        </Form.Item>
        <Button htmlType="submit" type="primary">
          回复
        </Button>
      </Form>
    </Card>
  );
}
