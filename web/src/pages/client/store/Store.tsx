import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Row, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { api } from '../../../api/client';

type Product = {
  id: string;
  name: string;
  description?: string;
  features?: Record<string, unknown>;
  pricings: Array<{ cycle: string; price: string; currency: string }>;
};

export default function StorePage() {
  const { data } = useQuery({
    queryKey: ['catalog'],
    queryFn: async () => (await api.get('/catalog/groups')).data as Array<{ name: string; products: Product[] }>,
  });
  return (
    <div>
      <Typography.Title level={3}>产品选购</Typography.Title>
      {(data || []).map((g) => (
        <div key={g.name} className="mb-6">
          <Typography.Title level={4}>{g.name}</Typography.Title>
          <Row gutter={16}>
            {g.products.map((p) => {
              const monthly = p.pricings.find((x) => x.cycle === 'MONTHLY' && x.currency === 'CNY');
              return (
                <Col span={8} key={p.id}>
                  <Card title={p.name} extra={monthly ? `¥${monthly.price}/月` : null}>
                    <p>{p.description}</p>
                    {p.features && (
                      <div className="mb-3">
                        {Object.entries(p.features).map(([k, v]) => (
                          <Tag key={k}>
                            {k}: {String(v)}
                          </Tag>
                        ))}
                      </div>
                    )}
                    <Link to={`/store/${p.id}`}>
                      <Button type="primary" block>
                        配置并购买
                      </Button>
                    </Link>
                  </Card>
                </Col>
              );
            })}
          </Row>
        </div>
      ))}
    </div>
  );
}
