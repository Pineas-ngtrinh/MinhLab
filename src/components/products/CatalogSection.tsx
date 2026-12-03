// Máy chủ đọc sản phẩm từ PostgreSQL rồi gửi dữ liệu cho trang chủ hoặc bộ sưu tập.
import { connection } from 'next/server';
import { CatalogService } from '../../server/catalog';
import HomeFeaturedProducts from '../home/HomeFeaturedProducts';
import { ProductGallery } from './ProductGallery';
import { CatalogNotice } from './CatalogNotice';

interface CatalogSectionProps {
  view: 'home' | 'collection';
}

export async function CatalogSection({view}: CatalogSectionProps) {
  // Chờ có người mở trang rồi mới đọc dữ liệu từ cơ sở dữ liệu.
  await connection();
  let catalog;
  try {
    catalog = await CatalogService.getStorefront();
  } catch {
    process.stderr.write('Catalogue: không thể đọc dữ liệu.\n');
  }
  if (!catalog) return <CatalogNotice state="error" />;
  return view === 'home' ? <HomeFeaturedProducts {...catalog} /> : <ProductGallery {...catalog} />;
}
