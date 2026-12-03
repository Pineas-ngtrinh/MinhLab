// Khai báo 3 vai trò hiện hành, thứ tự ưu tiên quyền và nhãn hiển thị trên website.
export type RoleCode = 'CUSTOMER' | 'WORKSHOP_OPERATOR' | 'ADMIN';

// Khi một tài khoản có nhiều vai trò, hệ thống lấy vai trò đứng trước trong mảng này.
export const ROLE_PRIORITY = ['ADMIN', 'WORKSHOP_OPERATOR', 'CUSTOMER'] as const;

export interface RoleInfo {
  code: RoleCode;
  name: string;
  description: string;
  badgeColor: string;
}

export const ROLES: Record<RoleCode, RoleInfo> = {
  ADMIN: {
    code: 'ADMIN',
    name: 'Quản Trị Viên Toàn Hệ Thống',
    description: 'Quản lý đơn hàng, đối soát thanh toán, bàn giao vận chuyển, xuất bản sản phẩm, cấu hình máy in và phân quyền nhân sự.',
    badgeColor: '#EB4037',
  },
  WORKSHOP_OPERATOR: {
    code: 'WORKSHOP_OPERATOR',
    name: 'Nhân viên vận hành xưởng',
    description: 'Thực hiện các công việc được quản trị viên giao trong mục Việc của tôi (thẩm định tệp kỹ thuật, chạy mẻ in, kiểm tra chất lượng và đóng gói).',
    badgeColor: '#C8A261',
  },
  CUSTOMER: {
    code: 'CUSTOMER',
    name: 'Khách Hàng Thành Viên',
    description: 'Mua sắm Art Toy độc bản, gửi tệp in 3D cá nhân, theo dõi lịch sử đơn và tiến độ xưởng.',
    badgeColor: '#6F9576',
  },
};

export function isRoleCode(value: unknown): value is RoleCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROLES, value);
}
