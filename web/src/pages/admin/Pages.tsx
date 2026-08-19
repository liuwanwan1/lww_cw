import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Form, Input, Modal, Select, Space, Switch, Table, Tag, message } from 'antd';
import { api, errMsg } from '../../api/client';
import { useState } from 'react';

export function AdminProducts() {
  const { data, refetch } = useQuery({ queryKey: ['ap'], queryFn: async () => (await api.get('/admin/products')).data });
  const groups = useQuery({ queryKey: ['ag'], queryFn: async () => (await api.get('/admin/product-groups')).data });
  const [open, setOpen] = useState(false);
  return (
    <Card
      title="产品"
      extra={
        <Button type="primary" onClick={() => setOpen(true)}>
          新建
        </Button>
      }
    >
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '名称', dataIndex: 'name' },
          { title: '类型', dataIndex: 'type' },
          { title: '模块', dataIndex: 'module' },
          { title: '库存', dataIndex: 'stock' },
          { title: '隐藏', dataIndex: 'hidden', render: (v) => (v ? '是' : '否') },
        ]}
      />
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title="新建产品">
        <Form
          layout="vertical"
          onFinish={async (v) => {
            try {
              await api.post('/admin/products', {
                ...v,
                pricings: [{ currency: 'CNY', cycle: 'MONTHLY', price: v.price }],
              });
              message.success('已创建');
              setOpen(false);
              refetch();
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          <Form.Item name="groupId" label="分组" rules={[{ required: true }]}>
            <Select options={(groups.data || []).map((g: { id: string; name: string }) => ({ value: g.id, label: g.name }))} />
          </Form.Item>
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="slug" label="Slug" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="type" label="类型" initialValue="VPS">
            <Select options={['VPS', 'HOSTING', 'DEDICATED', 'DOMAIN', 'SSL', 'OTHER'].map((x) => ({ value: x, label: x }))} />
          </Form.Item>
          <Form.Item name="price" label="月付价格" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Button htmlType="submit" type="primary">
            保存
          </Button>
        </Form>
      </Modal>
    </Card>
  );
}

export function AdminOrders() {
  const { data, refetch } = useQuery({ queryKey: ['ao'], queryFn: async () => (await api.get('/admin/orders')).data });
  return (
    <Card title="订单">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '编号', dataIndex: 'orderNo' },
          { title: '客户', dataIndex: ['client', 'clientNo'] },
          { title: '状态', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          { title: '金额', dataIndex: 'total' },
          {
            title: '操作',
            render: (_, r: any) =>
              r.status === 'FAILED' || r.status === 'PROVISIONING' ? (
                <Button
                  onClick={async () => {
                    await api.post(`/admin/orders/${r.id}/retry-provision`);
                    message.success('已重试');
                    refetch();
                  }}
                >
                  重试开通
                </Button>
              ) : null,
          },
        ]}
      />
    </Card>
  );
}

export function AdminInvoices() {
  const { data } = useQuery({ queryKey: ['ai'], queryFn: async () => (await api.get('/admin/invoices')).data });
  return (
    <Card title="账单">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '编号', dataIndex: 'invoiceNo' },
          { title: '状态', dataIndex: 'status' },
          { title: '金额', dataIndex: 'total' },
          { title: '客户', dataIndex: ['client', 'clientNo'] },
        ]}
      />
    </Card>
  );
}

export function AdminClients() {
  const { data, refetch } = useQuery({ queryKey: ['ac'], queryFn: async () => (await api.get('/admin/clients')).data });
  return (
    <Card title="客户">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '编号', dataIndex: 'clientNo' },
          { title: '邮箱', dataIndex: ['user', 'email'] },
          { title: '余额', dataIndex: 'balance' },
          { title: 'KYC', dataIndex: 'kycStatus' },
          {
            title: '充值',
            render: (_, r: any) => (
              <Button
                onClick={async () => {
                  const amount = prompt('金额');
                  if (!amount) return;
                  await api.post(`/admin/clients/${r.id}/recharge`, { amount, remark: '后台充值' });
                  message.success('已充值');
                  refetch();
                }}
              >
                充值
              </Button>
            ),
          },
        ]}
      />
    </Card>
  );
}

export function AdminServices() {
  const { data, refetch } = useQuery({ queryKey: ['as'], queryFn: async () => (await api.get('/admin/services')).data });
  const run = async (id: string, action: string) => {
    await api.post(`/admin/services/${id}/${action}`);
    message.success('已提交');
    refetch();
  };
  return (
    <Card title="服务">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '编号', dataIndex: 'serviceNo' },
          { title: '状态', dataIndex: 'status' },
          { title: '产品', dataIndex: ['product', 'name'] },
          {
            title: '操作',
            render: (_, r: any) => (
              <Space>
                <Button onClick={() => run(r.id, 'suspend')}>暂停</Button>
                <Button onClick={() => run(r.id, 'unsuspend')}>恢复</Button>
                <Button danger onClick={() => run(r.id, 'terminate')}>
                  终止
                </Button>
              </Space>
            ),
          },
        ]}
      />
    </Card>
  );
}

export function AdminTickets() {
  const { data } = useQuery({ queryKey: ['at'], queryFn: async () => (await api.get('/admin/tickets')).data });
  return (
    <Card title="工单">
      <Table
        rowKey="id"
        dataSource={data?.items || data || []}
        columns={[
          { title: '编号', dataIndex: 'ticketNo' },
          { title: '主题', dataIndex: 'subject' },
          { title: '状态', dataIndex: 'status' },
        ]}
      />
    </Card>
  );
}

export function AdminAffiliates() {
  const { data, refetch } = useQuery({ queryKey: ['af'], queryFn: async () => (await api.get('/admin/affiliates')).data });
  return (
    <Card title="推广">
      <Table
        rowKey="id"
        dataSource={data || []}
        expandable={{
          expandedRowRender: (r: any) => (
            <Table
              rowKey="id"
              dataSource={r.commissions}
              columns={[
                { title: '金额', dataIndex: 'amount' },
                { title: '状态', dataIndex: 'status' },
                {
                  title: '审核',
                  render: (_, c: any) =>
                    c.status === 'PENDING' ? (
                      <Button
                        onClick={async () => {
                          await api.post(`/admin/affiliates/commissions/${c.id}/approve`);
                          refetch();
                        }}
                      >
                        通过
                      </Button>
                    ) : null,
                },
              ]}
            />
          ),
        }}
        columns={[
          { title: '代码', dataIndex: 'code' },
          { title: '余额', dataIndex: 'balance' },
          { title: '累计', dataIndex: 'totalEarned' },
        ]}
      />
    </Card>
  );
}

export function AdminReports() {
  const { data } = useQuery({ queryKey: ['ar'], queryFn: async () => (await api.get('/admin/reports/revenue')).data });
  return (
    <Card title="收入报表">
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </Card>
  );
}

export function AdminSettings() {
  const { data, refetch } = useQuery({ queryKey: ['st'], queryFn: async () => (await api.get('/admin/settings')).data });
  const gws = useQuery({ queryKey: ['gw'], queryFn: async () => (await api.get('/admin/gateways')).data });
  if (!data) return null;
  return (
    <Card title="系统设置">
      <Form
        initialValues={data}
        onFinish={async (v) => {
          await api.patch('/admin/settings', v);
          message.success('已保存');
          refetch();
        }}
      >
        <Form.Item name="billing.invoiceDaysBefore" label="到期前几天出账">
          <Input />
        </Form.Item>
        <Form.Item name="billing.suspendAfterDays" label="逾期几天暂停">
          <Input />
        </Form.Item>
        <Form.Item name="billing.terminateAfterDays" label="逾期几天删除">
          <Input />
        </Form.Item>
        <Form.Item name="billing.taxRate" label="税率">
          <Input />
        </Form.Item>
        <Form.Item name="company.name" label="公司名称">
          <Input />
        </Form.Item>
        <Button htmlType="submit" type="primary">
          保存
        </Button>
      </Form>
      <Card title="支付网关" className="mt-4">
        <Table
          rowKey="id"
          dataSource={gws.data || []}
          columns={[
            { title: '名称', dataIndex: 'displayName' },
            {
              title: '启用',
              render: (_, r: any) => (
                <Switch
                  checked={r.enabled}
                  onChange={async (v) => {
                    await api.patch(`/admin/gateways/${r.id}`, { enabled: v });
                    gws.refetch();
                  }}
                />
              ),
            },
          ]}
        />
      </Card>
    </Card>
  );
}

export function AdminCron() {
  const { data, refetch } = useQuery({ queryKey: ['cron'], queryFn: async () => (await api.get('/admin/cron')).data });
  const run = async (job: string) => {
    await api.post(`/admin/cron/${job}`);
    message.success('已执行');
    refetch();
  };
  return (
    <Card
      title="自动化任务"
      extra={
        <Space>
          <Button onClick={() => run('renewal')}>生成续费账单</Button>
          <Button onClick={() => run('suspend')}>逾期暂停</Button>
          <Button onClick={() => run('terminate')}>逾期删除</Button>
          <Button onClick={() => run('provision')}>重试开通</Button>
        </Space>
      }
    >
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '任务', dataIndex: 'jobName' },
          { title: '状态', dataIndex: 'status' },
          { title: '开始', dataIndex: 'startedAt' },
          { title: '错误', dataIndex: 'error' },
        ]}
      />
    </Card>
  );
}

export function AdminAudit() {
  const { data } = useQuery({ queryKey: ['aud'], queryFn: async () => (await api.get('/admin/audit')).data });
  return (
    <Card title="审计日志">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '动作', dataIndex: 'action' },
          { title: '资源', dataIndex: 'resource' },
          { title: 'IP', dataIndex: 'ip' },
          { title: '时间', dataIndex: 'createdAt' },
        ]}
      />
    </Card>
  );
}

export function AdminStaff() {
  const { data } = useQuery({ queryKey: ['staff'], queryFn: async () => (await api.get('/admin/staff')).data });
  const roles = useQuery({ queryKey: ['roles'], queryFn: async () => (await api.get('/admin/roles')).data });
  return (
    <Card title="员工与角色">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '邮箱', dataIndex: 'email' },
          { title: '角色', render: (_, r: any) => r.roles.map((x) => x.role.name).join(',') },
        ]}
      />
      <pre className="mt-4">{JSON.stringify(roles.data, null, 2)}</pre>
    </Card>
  );
}

export function AdminServers() {
  const { data } = useQuery({ queryKey: ['srv'], queryFn: async () => (await api.get('/admin/servers')).data });
  return (
    <Card title="服务器">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '名称', dataIndex: 'name' },
          { title: '模块', dataIndex: 'module' },
          { title: '主机', dataIndex: 'hostname' },
          { title: '启用', dataIndex: 'active', render: (v) => (v ? '是' : '否') },
        ]}
      />
    </Card>
  );
}

export function AdminKyc() {
  const { data, refetch } = useQuery({ queryKey: ['kycA'], queryFn: async () => (await api.get('/admin/kyc')).data });
  return (
    <Card title="实名审核">
      <Table
        rowKey="id"
        dataSource={data || []}
        columns={[
          { title: '客户', dataIndex: ['client', 'clientNo'] },
          { title: '类型', dataIndex: 'type' },
          { title: '状态', dataIndex: 'status' },
          {
            title: '操作',
            render: (_, r: any) =>
              r.status === 'PENDING' ? (
                <Space>
                  <Button
                    onClick={async () => {
                      await api.post(`/admin/kyc/${r.id}/review`, { status: 'APPROVED' });
                      refetch();
                    }}
                  >
                    通过
                  </Button>
                  <Button
                    onClick={async () => {
                      await api.post(`/admin/kyc/${r.id}/review`, { status: 'REJECTED', reason: '资料不符' });
                      refetch();
                    }}
                  >
                    拒绝
                  </Button>
                </Space>
              ) : null,
          },
        ]}
      />
    </Card>
  );
}
