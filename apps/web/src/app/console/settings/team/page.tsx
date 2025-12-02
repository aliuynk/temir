'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';

import {
  getTenantDetails,
  getTenantMembers,
  inviteMember,
  listInvitations,
  removeTenantMember,
  revokeInvitation,
  updateTenantMemberRole,
  type InviteResponse,
  type ListInvitationsParams,
  type TenantDetailsResponse,
  type TenantRole,
  type UserTenantMembership,
} from '@ac/api-client';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ac/ui';
import {
  Check,
  Copy,
  Mail,
  MoreHorizontal,
  Plus,
  Shield,
  Trash2,
  UserMinus,
  Users,
} from 'lucide-react';

import { useAuthStore } from '@/stores';

export default function TeamSettingsPage() {
  const { getToken } = useAuth();
  const { currentTenant, canManageMembers } = useAuthStore();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tenantDetails, setTenantDetails] = useState<TenantDetailsResponse | null>(null);
  const [members, setMembers] = useState<UserTenantMembership[]>([]);
  const [invitations, setInvitations] = useState<InviteResponse[]>([]);

  // Invite dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TenantRole>('member');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  
  // Invite success state (shows the invite URL to copy)
  const [inviteSuccess, setInviteSuccess] = useState<{
    email: string;
    inviteUrl: string;
  } | null>(null);

  // Load data
  useEffect(() => {
    async function loadData() {
      if (!currentTenant) return;

      try {
        const token = await getToken();
        if (!token) return;

        setLoading(true);
        setError(null);

        const auth: RequestInit = {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        };

        const detailsRes = await getTenantDetails(currentTenant.id, auth);

        let membersRes: Awaited<ReturnType<typeof getTenantMembers>> | null =
          null;
        let invitesRes: Awaited<ReturnType<typeof listInvitations>> | null =
          null;

        if (canManageMembers()) {
          membersRes = await getTenantMembers(currentTenant.id, auth);
          invitesRes = await listInvitations(
            currentTenant.id,
            { status: 'pending' } as ListInvitationsParams,
            auth,
          );
        }

        setTenantDetails(detailsRes.data);
        setMembers(membersRes?.data ?? []);
        setInvitations(invitesRes?.data ?? []);
      } catch (err) {
        console.error('Failed to load team data:', err);
        setError(err instanceof Error ? err.message : 'Failed to load team data');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [currentTenant, getToken, canManageMembers]);

  const handleInvite = async () => {
    if (!currentTenant || !inviteEmail.trim()) return;

    try {
      const token = await getToken();
      if (!token) return;

      setInviteLoading(true);
      setInviteError(null);

      const auth: RequestInit = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };

      const { data: invite } = await inviteMember(
        currentTenant.id,
        { email: inviteEmail.trim(), role: inviteRole },
        auth,
      );

      // Add to list (without token for security)
      setInvitations((prev) => [
        { ...invite, token: undefined, inviteUrl: undefined },
        ...prev,
      ]);

      // Show success dialog with invite URL
      if (invite.inviteUrl) {
        setInviteSuccess({
          email: invite.email,
          inviteUrl: invite.inviteUrl,
        });
      }

      setInviteOpen(false);
      setInviteEmail('');
      setInviteRole('member');
    } catch (err) {
      console.error('Failed to send invitation:', err);
      setInviteError(err instanceof Error ? err.message : 'Failed to send invitation');
    } finally {
      setInviteLoading(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!currentTenant) return;

    try {
      const token = await getToken();
      if (!token) return;

      const auth: RequestInit = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };

      await revokeInvitation(currentTenant.id, inviteId, auth);
      setInvitations((prev) => prev.filter((i) => i.inviteId !== inviteId));
    } catch (err) {
      console.error('Failed to revoke invitation:', err);
    }
  };

  const handleUpdateRole = async (userId: string, newRole: TenantRole) => {
    if (!currentTenant) return;

    try {
      const token = await getToken();
      if (!token) return;

      const auth: RequestInit = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };

      const { data: updated } = await updateTenantMemberRole(
        currentTenant.id,
        userId,
        { role: newRole },
        auth,
      );
      setMembers((prev) =>
        prev.map((m) => (m.userId === updated.userId ? updated : m)),
      );
    } catch (err) {
      console.error('Failed to update role:', err);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!currentTenant) return;

    try {
      const token = await getToken();
      if (!token) return;

      const auth: RequestInit = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };

      await removeTenantMember(currentTenant.id, userId, auth);
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
    } catch (err) {
      console.error('Failed to remove member:', err);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-2 h-4 w-96" />
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  const canManage = canManageMembers();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Team Settings</h1>
        <p className="text-muted-foreground">
          Manage your workspace members and permissions.
        </p>
      </div>

      {/* Workspace Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            {tenantDetails?.name ?? currentTenant?.name}
          </CardTitle>
          <CardDescription>
            {tenantDetails?.memberCount ?? members.length} member
            {(tenantDetails?.memberCount ?? members.length) !== 1 ? 's' : ''}
          </CardDescription>
        </CardHeader>
      </Card>

      {/* Members */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Members</CardTitle>
            <CardDescription>
              People who have access to this workspace.
            </CardDescription>
          </div>
          {canManage && (
            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Invite member
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Invite a team member</DialogTitle>
                  <DialogDescription>
                    Send an invitation to join this workspace.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  {inviteError && (
                    <Alert variant="destructive">
                      <AlertDescription>{inviteError}</AlertDescription>
                    </Alert>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="email">Email address</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="colleague@company.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      disabled={inviteLoading}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="role">Role</Label>
                    <Select
                      value={inviteRole}
                      onValueChange={(v) => setInviteRole(v as TenantRole)}
                      disabled={inviteLoading}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="viewer">Viewer</SelectItem>
                        <SelectItem value="member">Member</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        {currentTenant?.role === 'owner' && (
                          <SelectItem value="owner">Owner</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {inviteRole === 'viewer' && 'Can view data but cannot run helpers.'}
                      {inviteRole === 'member' && 'Can view data and run helpers.'}
                      {inviteRole === 'admin' && 'Can manage members and integrations.'}
                      {inviteRole === 'owner' && 'Full access including billing and deletion.'}
                    </p>
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setInviteOpen(false)}
                    disabled={inviteLoading}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleInvite}
                    disabled={inviteLoading || !inviteEmail.trim()}
                  >
                    {inviteLoading ? 'Sending...' : 'Send invitation'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Joined</TableHead>
                {canManage && <TableHead className="w-[50px]" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => {
                const key =
                  member.userId ??
                  member.tenantId ??
                  `${member.createdAt ?? Math.random().toString(36)}`;

                return (
                  <TableRow key={key}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
                          <Users className="h-4 w-4" />
                        </div>
                        <span className="font-mono text-sm">
                          {member.userId ?? 'Unknown user'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <RoleBadge role={member.role ?? 'member'} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {member.createdAt
                        ? new Date(member.createdAt).toLocaleDateString()
                        : '--'}
                    </TableCell>
                    {canManage && (
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() =>
                                member.userId &&
                                handleUpdateRole(member.userId, 'viewer')
                              }
                              disabled={
                                !member.userId || member.role === 'viewer'
                              }
                            >
                              <Shield className="mr-2 h-4 w-4" />
                              Make Viewer
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                member.userId &&
                                handleUpdateRole(member.userId, 'member')
                              }
                              disabled={
                                !member.userId || member.role === 'member'
                              }
                            >
                              <Shield className="mr-2 h-4 w-4" />
                              Make Member
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                member.userId &&
                                handleUpdateRole(member.userId, 'admin')
                              }
                              disabled={
                                !member.userId || member.role === 'admin'
                              }
                            >
                              <Shield className="mr-2 h-4 w-4" />
                              Make Admin
                            </DropdownMenuItem>
                            <Separator className="my-1" />
                            <DropdownMenuItem
                              onClick={() =>
                                member.userId &&
                                handleRemoveMember(member.userId)
                              }
                              className="text-destructive focus:text-destructive"
                            >
                              <UserMinus className="mr-2 h-4 w-4" />
                              Remove from workspace
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Pending Invitations */}
      {canManage && invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              Pending Invitations
            </CardTitle>
            <CardDescription>
              Invitations that have been sent but not yet accepted.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="w-[50px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((invite) => (
                  <TableRow key={invite.inviteId}>
                    <TableCell>{invite.email}</TableCell>
                    <TableCell>
                      <RoleBadge role={invite.role} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(invite.expiresAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRevokeInvite(invite.inviteId)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Invite Success Dialog */}
      <InviteSuccessDialog
        open={!!inviteSuccess}
        onOpenChange={(open) => !open && setInviteSuccess(null)}
        email={inviteSuccess?.email ?? ''}
        inviteUrl={inviteSuccess?.inviteUrl ?? ''}
      />
    </div>
  );
}

function InviteSuccessDialog({
  open,
  onOpenChange,
  email,
  inviteUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
  inviteUrl: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invitation sent!</DialogTitle>
          <DialogDescription>
            An invitation has been created for <strong>{email}</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <p className="text-sm text-muted-foreground">
            Share this link with the invitee to let them join your workspace:
          </p>
          <div className="flex items-center gap-2">
            <Input
              value={inviteUrl}
              readOnly
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopy}
              className="shrink-0"
            >
              {copied ? (
                <Check className="h-4 w-4 text-green-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            This link expires in 7 days. The invitee will need to sign up or sign in
            to accept the invitation.
          </p>
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RoleBadge({ role }: { role: TenantRole }) {
  const variants: Record<TenantRole, 'default' | 'secondary' | 'outline'> = {
    owner: 'default',
    admin: 'secondary',
    member: 'outline',
    viewer: 'outline',
  };

  return (
    <Badge variant={variants[role]} className="capitalize">
      {role}
    </Badge>
  );
}
