-- Tenant Invitations
-- Enables invite-based onboarding for multi-tenant access

CREATE TABLE IF NOT EXISTS app_control.tenant_invitations (
  invite_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
  
  -- Invitation details
  email TEXT NOT NULL,                                    -- Email address of invitee
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  
  -- Invitation token (hashed for security)
  token_hash TEXT NOT NULL UNIQUE,                        -- SHA-256 hash of the invite token
  
  -- Inviter info
  invited_by_user_id TEXT NOT NULL,                       -- Clerk user ID of inviter
  message TEXT,                                           -- Optional personal message
  
  -- Status tracking
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  
  -- Result tracking
  accepted_by_user_id TEXT,                               -- Clerk user ID who accepted
  accepted_at TIMESTAMPTZ,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for looking up invitations by email (for showing pending invites to a user)
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_email ON app_control.tenant_invitations(email, status);

-- Index for looking up invitations by tenant (for admin management)
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_tenant ON app_control.tenant_invitations(tenant_id, status);

-- Index for token lookup (for accepting invitations)
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_token ON app_control.tenant_invitations(token_hash);

-- Prevent duplicate pending invitations for same email in same tenant
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_invitations_unique_pending 
  ON app_control.tenant_invitations(tenant_id, email) 
  WHERE status = 'pending';

-- Comments
COMMENT ON TABLE app_control.tenant_invitations IS 'Pending and historical invitations to join tenants';
COMMENT ON COLUMN app_control.tenant_invitations.token_hash IS 'SHA-256 hash of the invite token sent via email';
COMMENT ON COLUMN app_control.tenant_invitations.expires_at IS 'Invitation expires after this time (typically 7 days)';

