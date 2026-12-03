// Kiểu dữ liệu tùy chọn và kết quả phân trang dùng chung toàn hệ thống.
export interface PageOptions {
  page: number;
  pageSize: number;
  status?: string;
  search?: string;
}
export interface PageInfo {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
export interface PageResult<T> {
  data: T[];
  pagination: PageInfo;
}
