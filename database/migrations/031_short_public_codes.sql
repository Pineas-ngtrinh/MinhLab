-- Keep historical references stable while issuing short, readable codes for new records.
SELECT setval('product_code_seq', COALESCE(max(substring(product_code FROM 4)::bigint), 0) + 1, false)
  FROM products WHERE product_code ~ '^SP-[0-9]+$';
SELECT setval('variant_sku_seq', COALESCE(max(substring(sku FROM 5)::bigint), 0) + 1, false)
  FROM product_variants WHERE sku ~ '^SKU-[0-9]+$';
ALTER TABLE products ALTER COLUMN product_code SET DEFAULT ('SP-' || nextval('product_code_seq')::text);
ALTER TABLE product_variants ALTER COLUMN sku SET DEFAULT ('SKU-' || nextval('variant_sku_seq')::text);

CREATE SEQUENCE order_number_seq;
SELECT setval('order_number_seq', COALESCE(max(substring(order_number FROM 4)::bigint), 0) + 1, false)
  FROM orders WHERE order_number ~ '^DH-[0-9]+$';
ALTER TABLE orders ALTER COLUMN order_number SET DEFAULT ('DH-' || nextval('order_number_seq')::text);

CREATE SEQUENCE print_request_number_seq;
SELECT setval('print_request_number_seq', COALESCE(max(substring(request_number FROM 4)::bigint), 0) + 1, false)
  FROM print_requests WHERE request_number ~ '^YC-[0-9]+$';
ALTER TABLE print_requests ALTER COLUMN request_number SET DEFAULT ('YC-' || nextval('print_request_number_seq')::text);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minhlab_app') THEN
    GRANT USAGE, SELECT ON SEQUENCE order_number_seq, print_request_number_seq TO minhlab_app;
  END IF;
END $$;
