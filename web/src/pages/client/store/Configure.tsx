import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Form, Input, InputNumber, Select, Typography, message } from 'antd';
import { api, errMsg } from '../../../api/client';

export default function ConfigureProduct() {
  const { id } = useParams();
  const nav = useNavigate();
  const [cycle, setCycle] = useState('MONTHLY');
  const [coupon, setCoupon] = useState('');
  const [cfg, setCfg] = useState<Record<string, { valueId: string; qty?: number }>>({});
  const { data: product } = useQuery({
    queryKey: ['product', id],
    queryFn: async () => (await api.get(`/catalog/products/${id}`)).data,
  });
  const selections = useMemo(
    () =>
      Object.entries(cfg).map(([optionId, v]) => ({ optionId, valueId: v.valueId, qty: v.qty })),
    [cfg],
  );
  const quote = useQuery({
    queryKey: ['quote', id, cycle, coupon, selections],
    enabled: Boolean(product),
    queryFn: async () =>
      (
        await api.post('/catalog/quote', {
          items: [{ productId: product.id, cycle, config: selections }],
          couponCode: coupon || undefined,
        })
      ).data,
  });
  if (!product) return null;
  const cycles = product.pricings.filter((p: { currency: string }) => p.currency === 'CNY');
  return (
    <Card title={`配置 ${product.name}`}>
      <Form layout="vertical">
        <Form.Item label="计费周期">
          <Select
            value={cycle}
            onChange={setCycle}
            options={cycles.map((p: { cycle: string; price: string }) => ({
              value: p.cycle,
              label: `${p.cycle} — ¥${p.price}`,
            }))}
          />
        </Form.Item>
        {(product.configGroups || []).flatMap((g: { group: { options: Array<{ id: string; name: string; type: string; values: Array<{ id: string; label: string }> }> } }) =>
          g.group.options.map((opt) => (
            <Form.Item key={opt.id} label={opt.name}>
              {opt.type === 'QUANTITY' ? (
                <InputNumber
                  min={0}
                  max={10}
                  onChange={(n) =>
                    setCfg((s) => ({
                      ...s,
                      [opt.id]: { valueId: opt.values[0]?.id, qty: Number(n) || 0 },
                    }))
                  }
                />
              ) : (
                <Select
                  options={opt.values.map((v) => ({ value: v.id, label: v.label }))}
                  onChange={(valueId) => setCfg((s) => ({ ...s, [opt.id]: { valueId } }))}
                />
              )}
            </Form.Item>
          )),
        )}
        <Form.Item label="主机名">
          <Input id="hostname" placeholder="可选" />
        </Form.Item>
        <Form.Item label="优惠券">
          <Input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="WELCOME10" />
        </Form.Item>
        {quote.data && (
          <Card size="small" className="mb-4">
            <p>小计 {quote.data.quote.subtotal}</p>
            <p>优惠 {quote.data.quote.discount}</p>
            <p>税费 {quote.data.quote.tax}</p>
            <Typography.Title level={4}>应付 {quote.data.quote.total} {quote.data.currency}</Typography.Title>
          </Card>
        )}
        <Button
          type="primary"
          size="large"
          onClick={async () => {
            try {
              const hostname = (document.getElementById('hostname') as HTMLInputElement)?.value;
              const { data } = await api.post('/client/orders', {
                items: [{ productId: product.id, cycle, config: selections, hostname }],
                couponCode: coupon || undefined,
              });
              message.success('订单已创建');
              nav(`/invoices/${data.invoiceId || data.invoice?.id}`);
            } catch (e) {
              message.error(errMsg(e));
            }
          }}
        >
          下单并去支付
        </Button>
      </Form>
    </Card>
  );
}
