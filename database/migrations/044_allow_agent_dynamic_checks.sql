-- Cho phép Agent tự động lưu mẻ gom bàn in động (verified_by NULL khi tác nhân là production-agent,
-- còn thao tác người thật vẫn giữ khóa ngoại users.id) và đồng bộ các đơn đã hoàn tất đóng gói
-- ở mọi dòng nhưng chưa chuyển sang READY_TO_SHIP.

ALTER TABLE production_checks
  ALTER COLUMN verified_by DROP NOT NULL;

UPDATE orders o
SET order_status = 'READY_TO_SHIP',
    updated_at = now()
WHERE o.order_status IN ('CONFIRMED', 'IN_PRODUCTION')
  AND o.admin_archived_at IS NULL
  AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)
  AND NOT EXISTS (
    SELECT 1
    FROM order_items i
    LEFT JOIN production_requirements r ON r.order_item_id = i.id
    WHERE i.order_id = o.id
      AND (
        (i.item_type = 'READY_PRODUCT' AND r.dispatch_ready_at IS NULL)
        OR (i.item_type = 'CUSTOM_PRINT' AND i.custom_dispatch_ready_at IS NULL)
      )
  );
