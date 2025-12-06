-- ═══════════════════════════════════════════════════════════════════════════════
-- V5: User-Tenant Membership
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- User Tenants (Multi-Tenancy Membership)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_tenants (
    user_id VARCHAR(64) NOT NULL,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'member',
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    PRIMARY KEY (user_id, tenant_id),
    
    CONSTRAINT chk_user_tenants_role CHECK (role IN ('owner', 'admin', 'member', 'viewer'))
);

CREATE INDEX idx_user_tenants_user ON user_tenants(user_id);
CREATE INDEX idx_user_tenants_tenant ON user_tenants(tenant_id);
CREATE INDEX idx_user_tenants_role ON user_tenants(role);

COMMENT ON TABLE user_tenants IS 'User membership in tenants with role-based access';

CREATE TRIGGER trg_user_tenants_updated_at
    BEFORE UPDATE ON user_tenants
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Tenant Invitations
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenant_invitations (
    invite_id VARCHAR(64) PRIMARY KEY DEFAULT 'inv_' || gen_random_uuid()::TEXT,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    email VARCHAR(320) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'member',
    
    token_hash VARCHAR(128) NOT NULL,
    invited_by_user_id VARCHAR(64) NOT NULL,
    message TEXT,
    
    status VARCHAR(32) DEFAULT 'pending' NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    
    accepted_by_user_id VARCHAR(64),
    accepted_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT chk_invitation_role CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
    CONSTRAINT chk_invitation_status CHECK (status IN ('pending', 'accepted', 'expired', 'revoked'))
);

CREATE INDEX idx_tenant_invitations_tenant ON tenant_invitations(tenant_id);
CREATE INDEX idx_tenant_invitations_email ON tenant_invitations(email);
CREATE INDEX idx_tenant_invitations_status ON tenant_invitations(status) WHERE status = 'pending';
CREATE INDEX idx_tenant_invitations_expires ON tenant_invitations(expires_at) WHERE status = 'pending';

COMMENT ON TABLE tenant_invitations IS 'Pending invitations to join tenants';

CREATE TRIGGER trg_tenant_invitations_updated_at
    BEFORE UPDATE ON tenant_invitations
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

