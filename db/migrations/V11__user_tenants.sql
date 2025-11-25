-- User-Tenant membership table for multi-tenancy isolation
-- Each user can belong to multiple tenants with different roles

CREATE TABLE IF NOT EXISTS app_control.user_tenants (
  user_id TEXT NOT NULL,                -- External auth provider user ID (e.g., Clerk user_xxx)
  tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, tenant_id)
);

-- Index for looking up all tenants a user belongs to (most common query)
CREATE INDEX IF NOT EXISTS idx_user_tenants_user_id ON app_control.user_tenants(user_id);

-- Index for listing all members of a tenant
CREATE INDEX IF NOT EXISTS idx_user_tenants_tenant_id ON app_control.user_tenants(tenant_id);

-- Index for role-based queries (e.g., find all owners)
CREATE INDEX IF NOT EXISTS idx_user_tenants_role ON app_control.user_tenants(tenant_id, role);

-- Add comment for documentation
COMMENT ON TABLE app_control.user_tenants IS 'Maps users to tenants with role-based access control. Primary security boundary for multi-tenancy.';
COMMENT ON COLUMN app_control.user_tenants.user_id IS 'External auth provider user ID (Clerk sub claim)';
COMMENT ON COLUMN app_control.user_tenants.role IS 'Access level: owner (full control), admin (manage members), member (run helpers), viewer (read-only)';

