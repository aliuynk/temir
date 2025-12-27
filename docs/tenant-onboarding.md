# Tenant Onboarding System

**Status:** Active  
**Owner:** Platform  
**Last Updated:** November 2025

This document describes the multi-tenant onboarding system that connects Clerk users to Temir tenants.

---

## Overview

Temir uses a multi-tenant architecture where:

1. **Identity (Clerk)** - Users authenticate via Clerk, which provides the `user_id` (sub claim)
2. **Tenants** - Organizations/workspaces stored in `app_control.tenants`
3. **Memberships** - The `app_control.user_tenants` table bridges users to tenants with roles

The onboarding system provides the APIs and UI flows to create this user→tenant connection.

---

## Architecture

### Database Schema

```sql
-- Tenants table (V1)
CREATE TABLE app_control.tenants (
  tenant_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- User-tenant memberships (V11)
CREATE TABLE app_control.user_tenants (
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, tenant_id)
);

-- Invitations (V16)
CREATE TABLE app_control.tenant_invitations (
  invite_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id),
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by_user_id TEXT NOT NULL,
  message TEXT,
  status TEXT DEFAULT 'pending',
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_by_user_id TEXT,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Role Hierarchy

```
owner > admin > member > viewer
```

| Role     | Permissions                                                               |
| -------- | ------------------------------------------------------------------------- |
| `owner`  | All actions including `delete_tenant`, `manage_billing`                   |
| `admin`  | `read`, `run`, `manage_installs`, `manage_members`, `manage_integrations` |
| `member` | `read`, `run`                                                             |
| `viewer` | `read` only                                                               |

---

## API Endpoints

### Onboarding Controller (`/v1/onboarding`)

| Method   | Endpoint                               | Description                                       |
| -------- | -------------------------------------- | ------------------------------------------------- |
| `GET`    | `/status`                              | Get onboarding status (tenants + pending invites) |
| `POST`   | `/tenants`                             | Create a new tenant (user becomes owner)          |
| `GET`    | `/tenants`                             | List user's tenants (for switcher)                |
| `GET`    | `/tenants/:tenantId`                   | Get tenant details                                |
| `POST`   | `/tenants/:tenantId/invites`           | Invite a member                                   |
| `GET`    | `/tenants/:tenantId/invites`           | List invitations                                  |
| `DELETE` | `/tenants/:tenantId/invites/:inviteId` | Revoke invitation                                 |
| `POST`   | `/invites/accept`                      | Accept an invitation                              |

### Tenant Controller (`/v1/tenants`)

| Method   | Endpoint                     | Description         |
| -------- | ---------------------------- | ------------------- |
| `GET`    | `/`                          | List user's tenants |
| `GET`    | `/:tenantId/members`         | Get tenant members  |
| `POST`   | `/:tenantId/members`         | Add a member        |
| `PATCH`  | `/:tenantId/members/:userId` | Update member role  |
| `DELETE` | `/:tenantId/members/:userId` | Remove member       |

---

## User Flows

### 1. New User Signup

```
User signs up via Clerk
        │
        ▼
GET /v1/onboarding/status
        │
        ├── hasAnyTenant: false
        │   pendingInvites: []
        │           │
        │           ▼
        │   Redirect to /onboarding
        │           │
        │           ▼
        │   User creates workspace
        │           │
        │           ▼
        │   POST /v1/onboarding/tenants
        │   { name: "My Company" }
        │           │
        │           ▼
        │   User is now owner of new tenant
        │           │
        │           ▼
        │   Redirect to /console
        │
        └── hasAnyTenant: true
                    │
                    ▼
            Redirect to /console
```

### 2. Invitation Flow

```
Admin invites colleague
        │
        ▼
POST /v1/onboarding/tenants/:tenantId/invites
{ email: "colleague@company.com", role: "member" }
        │
        ▼
System generates secure token
        │
        ▼
Email sent with invite link (TODO)
        │
        ▼
Colleague clicks link, signs up/in
        │
        ▼
GET /v1/onboarding/status
{ pendingInvites: [{ inviteId, tenantName, role }] }
        │
        ▼
User accepts invitation
POST /v1/onboarding/invites/accept
{ token: "..." }
        │
        ▼
Membership created, redirect to /console
```

### 3. Tenant Switching

```
User has multiple tenants
        │
        ▼
GET /v1/onboarding/tenants
[{ tenantId, name, role }, ...]
        │
        ▼
User selects different tenant in UI
        │
        ▼
Auth store updated with new currentTenant
        │
        ▼
Page refreshes with new tenant context
```

---

## Frontend Components

### Onboarding Flow (`/onboarding`)

Located at `apps/web/src/app/onboarding/page.tsx`

- Checks onboarding status on mount
- Redirects to console if user already has tenants
- Shows create workspace or accept invitation options

### Tenant Switcher

Located at `apps/web/src/features/onboarding/components/tenant-switcher.tsx`

- Dropdown in console sidebar
- Shows current tenant name
- Lists all user's tenants
- Quick actions: manage workspace, create new

### Team Settings Page (`/console/settings/team`)

Located at `apps/web/src/app/console/settings/team/page.tsx`

- Lists all workspace members
- Invite new members via email
- Update member roles
- Remove members
- View/revoke pending invitations

### Tenant Initialization Hook

Located at `apps/web/src/features/onboarding/hooks/use-tenant-init.ts`

```typescript
const { loading, hasTenant, error, refresh } = useTenantInit({
  requireTenant: true, // Redirect to onboarding if no tenants
});
```

---

## Auth Store Integration

The `useAuthStore` Zustand store manages tenant context:

```typescript
interface AuthState {
  currentTenant: TenantInfo | null;
  tenants: TenantInfo[];
  permissions: Set<string>;

  setCurrentTenant: (tenant: TenantInfo | null) => void;
  setTenants: (tenants: TenantInfo[]) => void;
  hasPermission: (permission: string) => boolean;
  canManageMembers: () => boolean;
  // ...
}
```

### Persistence

- Current tenant ID saved to `localStorage` as `temir-current-tenant`
- On page load, attempts to restore previous selection
- Falls back to first available tenant

---

## Security Considerations

### Invitation Tokens

- Tokens are 32 random bytes, base64url encoded
- Only SHA-256 hash stored in database
- Tokens expire after 7 days by default
- One-time use (marked as accepted after use)

### Permission Checks

- `TenantGuard` enforces tenant access on all protected routes
- `@RequiresTenantAction` decorator checks specific permissions
- Role hierarchy prevents privilege escalation (can't assign higher role than own)

### Rate Limiting

- TODO: Add rate limiting on invitation creation
- TODO: Add rate limiting on invitation acceptance attempts

---

## Configuration

### Environment Variables

```bash
# Required for Clerk authentication
CLERK_ISSUER_URL=https://your-clerk-instance.clerk.accounts.dev

# Optional: Invitation email sending (TODO)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASSWORD=...
INVITE_FROM_EMAIL=noreply@temir.ai
```

---

## Testing

### Manual Testing

1. **Create Tenant Flow**

   ```bash
   # Get auth token from Clerk
   curl -X GET http://localhost:4000/v1/onboarding/status \
     -H "Authorization: Bearer $TOKEN"

   # Create tenant
   curl -X POST http://localhost:4000/v1/onboarding/tenants \
     -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"name": "Test Company"}'
   ```

2. **Invitation Flow**
   ```bash
   # Invite member
   curl -X POST http://localhost:4000/v1/onboarding/tenants/$TENANT_ID/invites \
     -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "test@example.com", "role": "member"}'
   ```

### Development Endpoints

For local development, use the dev controller:

```bash
# Join demo tenant as owner
curl -X POST http://localhost:4000/v1/dev/tenants/join/demo-tenant \
  -H "Authorization: Bearer $TOKEN"

# Check your memberships
curl -X GET http://localhost:4000/v1/dev/tenants/me \
  -H "Authorization: Bearer $TOKEN"
```

---

## Migration Guide

### From Demo Tenant

If you've been using the hardcoded `demo-tenant` for development:

1. Create a real tenant via `/onboarding`
2. Your new tenant will be auto-selected
3. Old demo-tenant data remains but is inaccessible without membership

### Adding to Existing Users

For existing users who need tenant access:

1. Admin invites them via Team Settings
2. Or use dev endpoint: `POST /v1/dev/tenants/join/:tenantId`

---

## Install System Integration

When a tenant is created, the system automatically installs all catalog helpers for the `console` surface. This ensures new users can immediately run helpers without manual installation.

### Auto-Install Flow

```
Tenant created via POST /v1/onboarding/tenants
        │
        ▼
TenantInstallService.autoInstallCatalogHelpers(tenantId)
        │
        ▼
For each helper in catalog:
  - Create install record (inst_xxx)
  - Surface = 'console'
        │
        ▼
User can immediately run helpers
```

### Install API Endpoints

| Method   | Endpoint                     | Description                 |
| -------- | ---------------------------- | --------------------------- |
| `GET`    | `/installs?tenantId=xxx`     | List tenant's installs      |
| `GET`    | `/installs/:id?tenantId=xxx` | Get install details         |
| `POST`   | `/installs`                  | Create install (add helper) |
| `DELETE` | `/installs/:id?tenantId=xxx` | Remove install              |

### Frontend Install Hook

```typescript
import { useInstalls } from '@/features/console/hooks/use-installs';

function HelpersPage() {
  const { installs, installMapping, addHelper, removeHelper } = useInstalls();

  // Get install ID for a helper
  const installId = installMapping.get('invoice-helper');

  // Add a new helper
  await addHelper('new-helper-id');
}
```

---

## Auto-Install Configuration

The auto-install behavior can be controlled via environment variables:

| Variable                   | Default   | Description                                         |
| -------------------------- | --------- | --------------------------------------------------- |
| `AUTO_INSTALL_ENABLED`     | `true`    | Enable/disable auto-install on tenant creation      |
| `AUTO_INSTALL_SURFACES`    | `console` | Comma-separated surfaces to install for             |
| `AUTO_INSTALL_HELPER_IDS`  | (all)     | Comma-separated helper IDs to install (empty = all) |
| `AUTO_INSTALL_EXCLUDE_IDS` | (none)    | Comma-separated helper IDs to exclude               |

Example production config:

```bash
# Only auto-install specific helpers
AUTO_INSTALL_ENABLED=true
AUTO_INSTALL_SURFACES=console
AUTO_INSTALL_HELPER_IDS=invoice-helper,slack-summarizer
AUTO_INSTALL_EXCLUDE_IDS=internal-test-helper
```

---

## Invitation Flow (End-to-End)

### Creating an Invitation

1. Admin calls `POST /v1/onboarding/tenants/:tenantId/invites`
2. Backend generates secure token, stores hash, returns:
   ```json
   {
     "inviteId": "inv_xxx",
     "email": "user@example.com",
     "role": "member",
     "token": "base64url-encoded-token",
     "inviteUrl": "https://console.temir.ai/onboarding?token=xxx"
   }
   ```
3. UI shows the invite URL for copying/sharing
4. (Future) Email is sent automatically with the invite URL

### Accepting an Invitation

1. Invitee clicks link: `/onboarding?token=xxx`
2. If not signed in, redirected to sign-in with token preserved
3. After sign-in, `OnboardingFlow` detects `token` param
4. Shows "Accept invitation" UI
5. On accept, calls `POST /v1/onboarding/invites/accept` with real token
6. Backend verifies token hash, creates membership
7. User redirected to console

---

## Marketplace Integration

### Add to Workspace Flow

The marketplace includes an "Add to Workspace" button that:

1. Checks if user is signed in (redirects to sign-in if not)
2. Checks if user has a workspace (redirects to onboarding if not)
3. Checks if helper is already installed (shows success if so)
4. Creates new install via `POST /v1/installs?tenantId=xxx`
5. Shows success dialog with option to open in console

**Component:** `apps/web/src/features/marketplace/components/add-to-workspace.tsx`

For helpers with multiple surfaces, a dropdown lets users choose which surface to install for.

---

## Production Auto-Install Policy

In production, auto-install is controlled by:

1. **Environment variables** (platform-wide policy)
2. **Manifest `onboarding.auto_install` flag** (per-helper opt-in)

### Manifest Schema

Helpers can opt into auto-install by adding to their manifest:

```json
{
  "schema": "temir.manifest.v1",
  "name": "my-helper",
  "onboarding": {
    "auto_install": true,
    "auto_install_surfaces": ["console"],
    "featured": true,
    "setup_instructions": "Optional setup guide shown during install"
  }
}
```

### Environment Variables

| Variable                             | Default (dev) | Default (prod)  | Description                              |
| ------------------------------------ | ------------- | --------------- | ---------------------------------------- |
| `AUTO_INSTALL_ENABLED`               | `true`        | `false`         | Master switch                            |
| `AUTO_INSTALL_REQUIRE_MANIFEST_FLAG` | `false`       | `true`          | Require `auto_install: true` in manifest |
| `AUTO_INSTALL_SURFACES`              | `console`     | `console`       | Default surfaces                         |
| `AUTO_INSTALL_HELPER_IDS`            | (all)         | (all with flag) | Explicit allow list                      |
| `AUTO_INSTALL_EXCLUDE_IDS`           | (none)        | (none)          | Explicit deny list                       |

### Behavior Matrix

| Environment | Manifest Flag                    | Result                       |
| ----------- | -------------------------------- | ---------------------------- |
| Development | Any                              | Auto-installed (all helpers) |
| Production  | `auto_install: true`             | Auto-installed               |
| Production  | `auto_install: false` or missing | Not auto-installed           |

---

## Changelog

| Date     | Change                                                                               |
| -------- | ------------------------------------------------------------------------------------ |
| Nov 2025 | Initial implementation: tenant creation, invitations, member management              |
| Nov 2025 | Added frontend onboarding flow, tenant switcher, team settings                       |
| Nov 2025 | Added install system: auto-install on tenant creation, install API, useInstalls hook |
| Nov 2025 | Removed demo-tenant fallbacks, wired real invite tokens via URL                      |
| Nov 2025 | Centralized onboarding check in useOnboardingCheck hook                              |
| Nov 2025 | Fixed console helpers list to be tenant-aware                                        |
| Nov 2025 | Fixed helper detail page to be install-aware                                         |
| Nov 2025 | Wired invitation flow end-to-end with real tokens                                    |
| Nov 2025 | Added auto-install policy configuration                                              |
| Nov 2025 | Fixed CreateInstallDto to use query param for tenantId                               |
| Nov 2025 | Added invite preview endpoint for showing workspace names                            |
| Nov 2025 | Refined invite UX with status-specific error states                                  |
| Nov 2025 | Added manifest `onboarding` schema for auto-install control                          |
| Nov 2025 | Added production auto-install policy (manifest flag required)                        |
| Nov 2025 | Built Marketplace "Add to Workspace" flow                                            |
| Nov 2025 | Added billing page with credits top-up, usage history                                |
| Nov 2025 | Added install pricing configuration (free/trial/paid modes)                          |
