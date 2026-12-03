ALTER TABLE telegram_outbox
  ADD COLUMN print_request_id uuid REFERENCES print_requests(id) ON DELETE CASCADE;

ALTER TABLE telegram_outbox
  DROP CONSTRAINT telegram_outbox_notification_type_check,
  DROP CONSTRAINT telegram_outbox_subject_check,
  ADD CONSTRAINT telegram_outbox_subject_check CHECK (
    (notification_type IN ('STORE_ORDER_CREATED', 'STORE_PAYMENT_DECLARED', 'STORE_PAYMENT_VERIFIED')
      AND order_number IS NOT NULL AND production_plan_id IS NULL AND print_request_id IS NULL)
    OR (notification_type = 'PRODUCTION_PLAN_DRAFTED'
      AND order_number IS NULL AND production_plan_id IS NOT NULL AND print_request_id IS NULL)
    OR (notification_type = 'PRINT_REQUEST_SUBMITTED'
      AND order_number IS NULL AND production_plan_id IS NULL AND print_request_id IS NOT NULL)
  );

CREATE INDEX idx_telegram_outbox_print_request
  ON telegram_outbox(print_request_id)
  WHERE print_request_id IS NOT NULL;
