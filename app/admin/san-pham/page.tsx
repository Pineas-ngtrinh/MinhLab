// Trang /admin/san-pham: quản lý danh mục, sản phẩm nháp, biến thể và xuất bản sản phẩm.
import type { Metadata } from 'next';
import { CatalogManager } from '../../../src/components/admin/catalog/CatalogManager';

export const metadata: Metadata = {title:'Sản phẩm | MinhLab',robots:{index:false,follow:false}};
export default function CatalogAdminPage() { return <CatalogManager />; }
