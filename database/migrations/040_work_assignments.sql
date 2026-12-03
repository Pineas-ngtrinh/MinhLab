-- Optional per-step work delegation (printing, QC, packing, technical findings) while preserving solo-ADMIN operation.
-- Keep "assigned to" separate from "performed by"; never backfill unknown historical performers.

ALTER TABLE production_jobs
  ADD COLUMN IF NOT EXISTS assigned_qc_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS started_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS finished_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assignment_version integer NOT NULL DEFAULT 1 CHECK (assignment_version > 0);

ALTER TABLE production_requirements
  ADD COLUMN IF NOT EXISTS assigned_packer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS packed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS dispatch_ready_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assignment_version integer NOT NULL DEFAULT 1 CHECK (assignment_version > 0);

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS custom_assigned_packer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_packed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_dispatch_ready_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_assignment_version integer NOT NULL DEFAULT 1 CHECK (custom_assignment_version > 0);

ALTER TABLE print_requests
  ADD COLUMN IF NOT EXISTS assignment_version integer NOT NULL DEFAULT 1 CHECK (assignment_version > 0),
  ADD COLUMN IF NOT EXISTS technical_findings text,
  ADD COLUMN IF NOT EXISTS technical_findings_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS technical_findings_at timestamptz,
  ADD COLUMN IF NOT EXISTS technical_flag boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_production_jobs_assigned_operator ON production_jobs(assigned_operator_id) WHERE assigned_operator_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_production_jobs_assigned_qc ON production_jobs(assigned_qc_id) WHERE assigned_qc_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_production_requirements_assigned_packer ON production_requirements(assigned_packer_id) WHERE assigned_packer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_custom_assigned_packer ON order_items(custom_assigned_packer_id) WHERE custom_assigned_packer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_print_requests_assigned_reviewer ON print_requests(assigned_reviewer_id) WHERE assigned_reviewer_id IS NOT NULL;

UPDATE roles
   SET description = 'Thực hiện các công việc được quản trị viên giao trong mục Việc của tôi (thẩm định tệp kỹ thuật, chạy mẻ in, kiểm tra chất lượng và đóng gói).'
 WHERE code = 'WORKSHOP_OPERATOR';

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minhlab_app') THEN
    GRANT UPDATE (
      custom_assigned_packer_id,
      custom_packed_by,
      custom_dispatch_ready_by,
      custom_assignment_version
    ) ON order_items TO minhlab_app;
  END IF;
END $$;
