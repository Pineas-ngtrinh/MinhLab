-- Bổ sung danh sách vật liệu in 3D chuẩn của xưởng MinhLab để biểu mẫu phát hành báo giá luôn có lựa chọn sẵn.
INSERT INTO materials (
  material_code,
  technology,
  material_type,
  manufacturer,
  product_name,
  color_name,
  color_hex,
  inventory_unit,
  unit_cost,
  status
)
VALUES
  ('PLA-BASIC', 'FDM', 'PLA', 'Bambu Lab', 'PLA Basic', 'Theo màu chốt', NULL, 'GRAM', 450.0000, 'ACTIVE'),
  ('PETG-HF', 'FDM', 'PETG', 'Bambu Lab', 'PETG HF', 'Theo màu chốt', NULL, 'GRAM', 500.0000, 'ACTIVE'),
  ('TPU-95A-HF', 'FDM', 'TPU', 'Bambu Lab', 'TPU 95A HF', 'Theo màu chốt', NULL, 'GRAM', 800.0000, 'ACTIVE'),
  ('RESIN-SLA', 'SLA', 'RESIN', 'MinhLab Studio', 'Resin (SLA)', 'Theo màu chốt', NULL, 'ML', 700.0000, 'ACTIVE')
ON CONFLICT (material_code) DO NOTHING;
