// Trang /theo-doi-don: nhận mã đơn và token trên URL rồi mở bảng theo dõi tiến độ đơn hàng.
import OrderTrackingPanel from '../../src/components/order-tracking/OrderTrackingPanel';

interface OrderTrackingPageProps {
  searchParams: Promise<{
    order?: string;
    token?: string;
  }>;
}

export default async function OrderTrackingPage({ searchParams }: OrderTrackingPageProps) {
  const params = await searchParams;
  return <OrderTrackingPanel orderNumber={params.order ?? ''} token={params.token ?? ''} />;
}
