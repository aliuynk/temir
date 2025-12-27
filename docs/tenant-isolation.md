# Tenant Isolation & Multi-Tenancy

Status: Active  
Owner: Platform

This document describes the multi-tenancy architecture and tenant isolation implementation for Temir.

## Overview

Temir is a multi-tenant platform where:

- **Tenants** are organizations (companies, teams) that use the platform
- **Users** can belong to multiple tenants with different roles
- **Resources** (helpers, installs, runs, uploads) are scoped to tenants
- **Access** is controlled by role-based permissions

Connector grants (OAuth2 authorizations) are also tenant-scoped, but **owned by an end-user actor** (Console user, Slack user, Hosted visitor). They are not shared across users by default; Tool Proxies resolve them at runtime via Run Token + actor identity. See `docs/connectors-and-grants.md`.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      Multi-Tenancy Model                                 │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────────┐     ┌─────────────────┐     ┌─────────────┐            │
│  │    User     │────►│  user_tenants   │◄────│   Tenant    │            │
│  │  (Clerk)    │     │  (membership)   │     │             │            │
│  └─────────────┘     └─────────────────┘     └──────┬──────┘            │
│                              │                      │                    │
│                              │ role                 │ owns               │
│                              │                      │                    │
│                              ▼                      ▼                    │
│                      ┌───────────────┐      ┌──────────────┐            │
│                      │   Permission  │      │  Resources   │            │
│                      │     Check     │      │  - installs  │            │
│                      │               │      │  - runs      │            │
│                      └───────────────┘      │  - uploads   │            │
│                                             │  - slack     │            │
│                                             └──────────────┘            │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

## Role Hierarchy

```
owner > admin > member > viewer
```

| Role     | Description           | Permissions                        |
| -------- | --------------------- | ---------------------------------- |
| `owner`  | Tenant creator/owner  | All actions                        |
| `admin`  | Administrative access | Everything except billing/deletion |
| `member` | Standard team member  | Read and run helpers               |
| `viewer` | Read-only access      | View only                          |

### Permission Matrix

| Action                | viewer | member | admin | owner |
| --------------------- | ------ | ------ | ----- | ----- |
| `read`                | ✅     | ✅     | ✅    | ✅    |
| `run`                 | ❌     | ✅     | ✅    | ✅    |
| `manage_installs`     | ❌     | ❌     | ✅    | ✅    |
| `manage_members`      | ❌     | ❌     | ✅    | ✅    |
| `manage_integrations` | ❌     | ❌     | ✅    | ✅    |
| `manage_billing`      | ❌     | ❌     | ❌    | ✅    |
| `delete_tenant`       | ❌     | ❌     | ❌    | ✅    |

## Database Schema

### user_tenants Table

```sql
CREATE TABLE app_control.user_tenants (
  user_id TEXT NOT NULL,           -- Clerk user ID
  tenant_id TEXT NOT NULL,         -- Tenant ID
  role TEXT NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, tenant_id),

  CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
```

## Implementation

### TenantGuard

The `TenantGuard` is a NestJS guard that enforces tenant isolation on all protected routes:

```typescript
@UseGuards(ClerkAuthGuard, TenantGuard)
export class RunsController {
  // All routes require valid tenant context
}
```

**Guard Flow:**

1. Extract `tenantId` from request (body, query, or params)
2. Verify authenticated user exists
3. Look up user's role in the tenant
4. Verify user has required permissions
5. Attach `TenantContextPayload` to request

### TenantParam Decorator

Specifies where to find the `tenantId` in the request:

```typescript
@Post()
@TenantParam('tenantId')  // Look in body.tenantId
async createRun(@Body() dto: CreateRunDto) { }

@Get(':id')
@TenantParam('tenantId')  // Look in query.tenantId
async getRun(@Query('tenantId') tenantId: string) { }
```

### TenantContext Decorator

Extracts the validated tenant context:

```typescript
@Get(':id')
async getRun(
  @TenantContext() ctx: TenantContextPayload,
) {
  // ctx.tenantId - validated tenant
  // ctx.userId - authenticated user
  // ctx.role - user's role in tenant
}
```

### RequiresTenantAction Decorator

Enforces specific permissions:

```typescript
@Delete(':id')
@RequiresTenantAction('manage_installs')
async deleteInstall() {
  // Only admins and owners can access
}
```

## API Endpoints

### Member Management

```
# Add member to tenant
POST /v1/tenants/:tenantId/members
{
  "userId": "user_xxx",
  "role": "member"
}

# List tenant members
GET /v1/tenants/:tenantId/members

# Update member role
PATCH /v1/tenants/:tenantId/members/:userId
{
  "role": "admin"
}

# Remove member
DELETE /v1/tenants/:tenantId/members/:userId
```

### Development Endpoints

For local development and testing:

```
# Join a tenant (self-service)
POST /v1/dev/tenants/join
{
  "tenantId": "demo-tenant",
  "role": "member"
}

# Leave a tenant
POST /v1/dev/tenants/leave
{
  "tenantId": "demo-tenant"
}

# List my memberships
GET /v1/dev/tenants/memberships
```

## Security Enforcement

### Defense in Depth

1. **Guard Level**: TenantGuard verifies membership
2. **Service Level**: TenantService checks permissions
3. **Repository Level**: Queries include tenant_id where clause
4. **Database Level**: Foreign keys ensure referential integrity

### Example: Run Creation

```typescript
@Post()
@TenantParam('tenantId')
async createRun(
  @Body() dto: CreateRunDto,
  @TenantContext() ctx: TenantContextPayload,
) {
  // 1. TenantGuard already verified user has access to tenantId

  // 2. Verify install belongs to tenant (defense in depth)
  const install = await this.installsRepo.findById(dto.installId);
  if (install.tenant_id !== ctx.tenantId) {
    throw new ForbiddenException('Install does not belong to tenant');
  }

  // 3. Create run with tenant context
  return this.runs.createRun(dto);
}
```

### Role Hierarchy Enforcement

When updating roles, the hierarchy is enforced:

```typescript
// User can only assign roles below their own
// owner can assign: admin, member, viewer
// admin can assign: member, viewer
// member/viewer cannot assign roles
```

### Owner Protection

- Every tenant must have at least one owner
- Owners cannot demote themselves if they're the last owner
- Only owners can delete the tenant

## Testing

### Unit Tests

```typescript
describe('TenantGuard', () => {
  it('should allow access when user is member of tenant', async () => {
    // Setup mock to return 'member' role
    userTenantsRepo.findByUserAndTenant.mockResolvedValue({
      role: 'member',
    });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should deny access when user is not member', async () => {
    userTenantsRepo.findByUserAndTenant.mockResolvedValue(null);

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });
});
```

### Integration Tests

```typescript
describe('Tenant API', () => {
  it('should prevent cross-tenant access', async () => {
    // User A in Tenant 1
    // User A tries to access Tenant 2 resource
    const response = await request(app)
      .get('/v1/runs/run_xxx?tenantId=tenant-2')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(response.status).toBe(403);
  });
});
```

## Migration Guide

### Adding Tenant Isolation to New Resources

1. Add `tenant_id` column to table with foreign key
2. Add index on `tenant_id`
3. Update repository to include tenant in queries
4. Use `TenantGuard` and `TenantParam` on controller
5. Verify tenant ownership in service layer

### Example Migration

```sql
ALTER TABLE new_resources
ADD COLUMN tenant_id TEXT NOT NULL
REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE;

CREATE INDEX idx_new_resources_tenant
ON new_resources(tenant_id);
```

## Troubleshooting

### Common Issues

| Issue             | Cause                       | Solution                       |
| ----------------- | --------------------------- | ------------------------------ |
| 403 Forbidden     | User not in tenant          | Add user via member management |
| Missing tenantId  | Request missing param       | Add `tenantId` to body/query   |
| Role insufficient | Action requires higher role | Upgrade user role              |

### Debug Logging

Enable debug logs to trace tenant resolution:

```typescript
this.logger.debug(`Tenant context resolved: user=${userId}, tenant=${tenantId}, role=${role}`);
```

## Future Enhancements

1. **Tenant Invitations** — Email-based invite flow
2. **SSO Integration** — Auto-provision based on IdP groups
3. **Tenant Hierarchy** — Parent/child tenant relationships
4. **Resource Quotas** — Per-tenant limits on runs, uploads, etc.
