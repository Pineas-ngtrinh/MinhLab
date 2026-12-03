ALTER TABLE print_requests ADD COLUMN admin_archived_at timestamptz;
ALTER TABLE print_requests ADD COLUMN admin_archived_by uuid REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE print_requests ADD CONSTRAINT print_request_archive_check CHECK (
  (admin_archived_at IS NULL AND admin_archived_by IS NULL)
  OR (admin_archived_at IS NOT NULL AND admin_archived_by IS NOT NULL
    AND COALESCE(closed_reason, '') <> 'CONVERTED')
);
CREATE INDEX print_requests_visible ON print_requests(created_at DESC, id DESC) WHERE admin_archived_at IS NULL;
