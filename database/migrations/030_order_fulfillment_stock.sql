ALTER TABLE order_items ADD COLUMN production_mode_snapshot varchar(20)
  CHECK (production_mode_snapshot IN ('MADE_TO_ORDER','IN_STOCK'));

-- Pending prepaid orders have not entered the legacy workshop flow.
UPDATE order_items i SET production_mode_snapshot='MADE_TO_ORDER'
FROM orders o, product_variants v, products p
WHERE i.order_id=o.id AND i.product_variant_id=v.id AND v.product_id=p.id
  AND i.item_type='READY_PRODUCT' AND p.production_mode='MADE_TO_ORDER'
  AND o.payment_timing='PREPAID' AND o.order_status IN ('PENDING_PAYMENT','CONFIRMED')
  AND NOT EXISTS (SELECT 1 FROM production_jobs j WHERE j.order_item_id=i.id);

-- Checkout can allocate confirmed finished goods without opening a print plan.
ALTER TABLE production_supplies ALTER COLUMN plan_id DROP NOT NULL;
ALTER TABLE production_supplies ADD CONSTRAINT ck_checkout_finished_supply CHECK (
  plan_id IS NOT NULL OR
  (job_id IS NULL AND component_revision_id IS NULL AND stock_key LIKE 'finished:%'
    AND good=quantity AND failed=0 AND inspected_at IS NOT NULL)
);
CREATE UNIQUE INDEX uq_checkout_finished_supply ON production_supplies(order_item_id) WHERE plan_id IS NULL;

ALTER TABLE refunds ADD COLUMN cancellation_order_id uuid REFERENCES orders(id) ON DELETE RESTRICT;
ALTER TABLE refunds ADD CONSTRAINT ck_refund_workflow CHECK (return_request_id IS NULL OR cancellation_order_id IS NULL);
CREATE UNIQUE INDEX uq_refunds_cancelled_order ON refunds(cancellation_order_id) WHERE cancellation_order_id IS NOT NULL;

CREATE INDEX idx_shipments_order ON shipments(order_id);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='minhlab_app') THEN
    GRANT INSERT ON shipments TO minhlab_app;
    GRANT UPDATE(status,delivered_at) ON shipments TO minhlab_app;
  END IF;
END $$;
