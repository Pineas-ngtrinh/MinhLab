-- Retire FILE_REVIEWER and PRINT_OPERATOR by consolidating workshop duties into WORKSHOP_OPERATOR.
-- Retain legacy user_roles rows for audit traceability without granting ADMIN access.
INSERT INTO roles(code,name,description)
VALUES
  ('CUSTOMER','Khách hàng thành viên','Mua hàng và quản lý yêu cầu của chính mình'),
  ('WORKSHOP_OPERATOR','Nhân viên vận hành xưởng','Nhập sản phẩm/định mức nháp, thẩm định tệp & báo giá, lập/duyệt kế hoạch, vận hành mẻ in, QC và đóng gói cho cả catalogue và in theo tệp.')
ON CONFLICT(code) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description
  WHERE roles.code = 'WORKSHOP_OPERATOR';

INSERT INTO user_roles(user_id,role_id)
SELECT DISTINCT ur.user_id, target.id
FROM user_roles ur
JOIN roles legacy ON legacy.id = ur.role_id AND legacy.code IN ('FILE_REVIEWER', 'PRINT_OPERATOR')
JOIN roles target ON target.code IN ('CUSTOMER', 'WORKSHOP_OPERATOR')
ON CONFLICT(user_id,role_id) DO NOTHING;

UPDATE roles SET is_active = false WHERE code IN ('FILE_REVIEWER', 'PRINT_OPERATOR');

COMMENT ON COLUMN roles.code IS 'CUSTOMER, WORKSHOP_OPERATOR, ADMIN; STAFF, FILE_REVIEWER, PRINT_OPERATOR retired';
