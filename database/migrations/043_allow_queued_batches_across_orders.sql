-- Cho phép nhiều đợt đơn (Catalogue và In theo tệp) cùng xếp hàng chờ in trên cùng máy in;
-- tầng nghiệp vụ vẫn bảo đảm mỗi máy chỉ chạy thực tế 1 mẻ PRINTING tại một thời điểm.
DROP INDEX IF EXISTS one_active_machine_hold;
CREATE INDEX IF NOT EXISTS idx_production_holds_printer_active
  ON production_holds(printer_id) WHERE released_at IS NULL;
