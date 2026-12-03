WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY user_id ORDER BY is_default DESC, created_at, id
  ) AS position
  FROM addresses
)
UPDATE addresses AS address
SET is_default = ranked.position = 1
FROM ranked
WHERE address.id = ranked.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_addresses_one_default_per_user
  ON addresses (user_id)
  WHERE is_default = true;
