// Kiểu dữ liệu DTO cho hàng đợi chế tác rút gọn của xưởng.
export interface ProductionQueueItem {
  orderNumber: string;
  status: string;
  workshopManaged?: boolean;
  items: { name: string; quantity: number; material?: string; color?: string }[];
}
