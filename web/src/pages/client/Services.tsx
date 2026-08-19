import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Descriptions, Input, Modal, Select, Space, Switch, Table, Tag, message } from 'antd';
import { Link, useParams } from 'react-router-dom';
import { api, errMsg } from '../../api/client';
import { useState } from 'react';

export default function ServicesPage() {
  const { data } = useQuery({
    queryKey: ['services'],
    queryFn: async () => (await api.get('/client/services')).data,
  });
  return (
    <Card title="我的产品">
      <Table
        rowKey="id"
        dataSource={data?.items || []}
        columns={[
          { title: '编号', dataIndex: 'serviceNo', render: (v, r: any) => <Link to={`/services/${r.id}`}>{v}</Link> },
          { title: '产品', dataIndex: ['product', 'name'] },
          { title: '状态', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          { title: '到期', dataIndex: 'nextDueDate' },
          { title: 'IP', dataIndex: 'dedicatedIp' },
        ]}
      />
    </Card>
  );
}

export function ServiceDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['service', id],
    queryFn: async () => (await api.get(`/client/services/${id}`)).data,
  });
  const [pwd, setPwd] = useState('');
  const act = async (path: string, body?: object) => {
    try {
      await api.post(`/client/services/${id}/${path}`, body);
      message.success('已提交');
      qc.invalidateQueries({ queryKey: ['service', id] });
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  if (!data) return null;
  return (
    <Card title={data.serviceNo}>
      <Descriptions bordered column={2} className="mb-4">
        <Descriptions.Item label="产品">{data.product?.name}</Descriptions.Item>
        <Descriptions.Item label="状态">{data.status}</Descriptions.Item>
        <Descriptions.Item label="IP">{data.dedicatedIp}</Descriptions.Item>
        <Descriptions.Item label="用户名">{data.username}</Descriptions.Item>
        <Descriptions.Item label="密码">{data.password}</Descriptions.Item>
        <Descriptions.Item label="到期">{data.nextDueDate}</Descriptions.Item>
        <Descriptions.Item label="周期金额">
          {data.amount} {data.currency} / {data.cycle}
        </Descriptions.Item>
        <Descriptions.Item label="自动续费">
          <Switch
            checked={data.autoRenew}
            onChange={(v) => api.patch(`/client/services/${id}/auto-renew`, { autoRenew: v })}
          />
        </Descriptions.Item>
      </Descriptions>
      {data.usage && (
        <Card size="small" title="用量" className="mb-4">
          <pre>{JSON.stringify(data.usage, null, 2)}</pre>
        </Card>
      )}
      <Space wrap>
        <Button onClick={() => act('renew')}>续费出账</Button>
        <Button onClick={() => act('power', { action: 'reboot' })}>重启</Button>
        <Button onClick={() => act('power', { action: 'shutdown' })}>关机</Button>
        <Button onClick={() => act('power', { action: 'start' })}>开机</Button>
        <Button onClick={() => act('reinstall', { osTemplate: 'ubuntu-22.04' })}>重装 Ubuntu 22.04</Button>
      </Space>
      <div className="mt-4">
        <Input.Password style={{ width: 240 }} value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="新密码" />
        <Button className="ml-2" onClick={() => act('password', { password: pwd })}>
          重置密码
        </Button>
      </div>
    </Card>
  );
}
