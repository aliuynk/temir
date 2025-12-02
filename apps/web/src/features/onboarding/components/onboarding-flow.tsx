'use client';

import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  acceptInvitation,
  createTenant,
  previewInvitation,
  type OnboardingStatusResponse,
  type TenantRole
} from '@ac/api-client';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Skeleton,
} from '@ac/ui';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Mail,
  Plus,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';

import { useAuthStore } from '@/stores';

interface OnboardingFlowProps {
  initialStatus: OnboardingStatusResponse | null;
  /** Invite token from URL for direct invitation acceptance */
  inviteToken?: string | null;
}

type OnboardingStep = 'welcome' | 'create' | 'pending-invites' | 'accept-invite' | 'success';

export function OnboardingFlow({ initialStatus, inviteToken }: OnboardingFlowProps) {
  const { getToken, isSignedIn } = useAuth();
  const router = useRouter();
  const { setCurrentTenant, setTenants } = useAuthStore();

  const [step, setStep] = useState<OnboardingStep>(() => {
    // If we have an invite token from URL, go directly to accept flow
    if (inviteToken) {
      return 'accept-invite';
    }
    if (initialStatus?.pendingInvites.length) {
      return 'pending-invites';
    }
    return 'welcome';
  });

  // State for direct invite acceptance
  const [invitePreview, setInvitePreview] = useState<{
    valid?: boolean;
    tenantName?: string;
    role?: TenantRole;
    expiresAt?: string;
    status?: 'pending' | 'accepted' | 'expired' | 'revoked';
    message?: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(!!inviteToken);
  const [acceptingDirectInvite, setAcceptingDirectInvite] = useState(false);
  const [directInviteError, setDirectInviteError] = useState<string | null>(null);

  const [tenantName, setTenantName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTenant, setCreatedTenant] = useState<{
    tenantId: string;
    name: string;
    role: TenantRole;
  } | null>(null);

  const pendingInvites = initialStatus?.pendingInvites ?? [];

  // Load invite preview when we have a token
  useEffect(() => {
    if (!inviteToken) return;

    async function loadPreview() {
      setPreviewLoading(true);
      try {
        const { data: preview } = await previewInvitation({ token: inviteToken! });
        setInvitePreview(preview);
      } catch (err) {
        console.error('Failed to preview invitation:', err);
        setInvitePreview({ valid: false, message: 'Failed to load invitation details' });
      } finally {
        setPreviewLoading(false);
      }
    }

    loadPreview();
  }, [inviteToken]);

  const handleCreateTenant = async () => {
    if (!tenantName.trim()) {
      setError('Please enter a workspace name');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const token = await getToken();
      if (!token) {
        router.push('/sign-in');
        return;
      }

      const { data: result } = await createTenant(
        {
          name: tenantName.trim(),
          slug: tenantSlug.trim() || undefined,
        },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      // Update auth store
      const tenantInfo = {
        id: result.tenantId,
        name: result.name,
        slug: result.slug,
        role: result.role,
      };

      setCurrentTenant(tenantInfo);
      setTenants([tenantInfo]);
      setCreatedTenant({
        tenantId: result.tenantId,
        name: result.name,
        role: result.role,
      });
      setStep('success');
    } catch (err) {
      console.error('Failed to create tenant:', err);
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (inviteId: string, token?: string) => {
    setLoading(true);
    setError(null);

    try {
      if (!token) {
        setError('Invitation token is missing. Please use the invite link from your email.');
        setLoading(false);
        return;
      }

      const authToken = await getToken();
      if (!authToken) {
        router.push('/sign-in');
        return;
      }

      const { data: result } = await acceptInvitation(
        { token },
        { headers: { Authorization: `Bearer ${authToken}` } },
      );

      // Find the invite to get the tenant name (fallback to API response)
      const invite = pendingInvites.find((i) => i.inviteId === inviteId);

      // Update auth store
      const tenantInfo = {
        id: result.tenantId,
        name: result.tenantName || invite?.tenantName || 'Workspace',
        slug: result.tenantSlug || result.tenantId,
        role: result.role,
      };

      setCurrentTenant(tenantInfo);
      setCreatedTenant({
        tenantId: result.tenantId,
        name: tenantInfo.name,
        role: result.role,
      });
      setStep('success');
    } catch (err) {
      console.error('Failed to accept invitation:', err);
      setError(err instanceof Error ? err.message : 'Failed to accept invitation');
    } finally {
      setLoading(false);
    }
  };

  // Handle direct invite token acceptance (from URL)
  const handleAcceptDirectInvite = async () => {
    if (!inviteToken) return;

    setAcceptingDirectInvite(true);
    setDirectInviteError(null);

    try {
      const authToken = await getToken();
      if (!authToken) {
        // Preserve token in redirect
        router.push(`/sign-in?redirect_url=${encodeURIComponent(`/onboarding?token=${inviteToken}`)}`);
        return;
      }

      const { data: result } = await acceptInvitation(
        { token: inviteToken },
        { headers: { Authorization: `Bearer ${authToken}` } },
      );

      // Update auth store with full info from response
      const tenantInfo = {
        id: result.tenantId,
        name: result.tenantName,
        slug: result.tenantSlug,
        role: result.role,
      };

      setCurrentTenant(tenantInfo);
      setCreatedTenant({
        tenantId: result.tenantId,
        name: result.tenantName,
        role: result.role,
      });
      setStep('success');
    } catch (err) {
      console.error('Failed to accept invitation:', err);
      setDirectInviteError(
        err instanceof Error ? err.message : 'Failed to accept invitation',
      );
    } finally {
      setAcceptingDirectInvite(false);
    }
  };

  const handleContinue = () => {
    router.push('/console');
  };

  const generateSlug = (name: string) => {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 30);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-background to-muted/30 p-4">
      <div className="w-full max-w-lg">
        {/* Welcome Step */}
        {step === 'welcome' && (
          <Card className="border-0 shadow-2xl">
            <CardHeader className="space-y-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                <Building2 className="h-8 w-8 text-primary" />
              </div>
              <div>
                <CardTitle className="text-2xl">Welcome to Agent Commons</CardTitle>
                <CardDescription className="mt-2">
                  To get started, create a workspace for your team or accept a pending invitation.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button
                onClick={() => setStep('create')}
                className="w-full"
                size="lg"
              >
                <Plus className="mr-2 h-4 w-4" />
                Create a new workspace
              </Button>

              {pendingInvites.length > 0 && (
                <>
                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-card px-2 text-muted-foreground">
                        Or
                      </span>
                    </div>
                  </div>

                  <Button
                    onClick={() => setStep('pending-invites')}
                    variant="outline"
                    className="w-full"
                    size="lg"
                  >
                    <Mail className="mr-2 h-4 w-4" />
                    View {pendingInvites.length} pending invitation
                    {pendingInvites.length > 1 ? 's' : ''}
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* Create Tenant Step */}
        {step === 'create' && (
          <Card className="border-0 shadow-2xl">
            <CardHeader className="space-y-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                <Users className="h-8 w-8 text-primary" />
              </div>
              <div>
                <CardTitle className="text-2xl">Create your workspace</CardTitle>
                <CardDescription className="mt-2">
                  A workspace is where your team manages helpers, runs, and billing.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="name">Workspace name</Label>
                <Input
                  id="name"
                  placeholder="Acme Corp"
                  value={tenantName}
                  onChange={(e) => {
                    setTenantName(e.target.value);
                    if (!tenantSlug || tenantSlug === generateSlug(tenantName)) {
                      setTenantSlug(generateSlug(e.target.value));
                    }
                  }}
                  disabled={loading}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="slug">
                  Workspace URL{' '}
                  <span className="text-muted-foreground">(optional)</span>
                </Label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    agentcommons.ai/
                  </span>
                  <Input
                    id="slug"
                    placeholder="acme-corp"
                    value={tenantSlug}
                    onChange={(e) => setTenantSlug(e.target.value)}
                    disabled={loading}
                    className="flex-1"
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setStep('welcome')}
                disabled={loading}
                className="flex-1"
              >
                Back
              </Button>
              <Button
                onClick={handleCreateTenant}
                disabled={loading || !tenantName.trim()}
                className="flex-1"
              >
                {loading ? 'Creating...' : 'Create workspace'}
              </Button>
            </CardFooter>
          </Card>
        )}

        {/* Direct Invite Token Step (from URL) */}
        {step === 'accept-invite' && inviteToken && (
          <Card className="border-0 shadow-2xl">
            <CardHeader className="space-y-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                <Mail className="h-8 w-8 text-primary" />
              </div>
              <div>
                <CardTitle className="text-2xl">
                  {previewLoading
                    ? 'Loading invitation...'
                    : invitePreview?.valid
                      ? 'Join workspace'
                      : 'Invitation issue'}
                </CardTitle>
                {!previewLoading && invitePreview?.valid && (
                  <CardDescription className="mt-2">
                    You've been invited to join <strong>{invitePreview.tenantName}</strong>
                  </CardDescription>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {previewLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : invitePreview?.valid ? (
                <>
                  {/* Valid invitation */}
                  <div className="rounded-lg border bg-muted/50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Workspace</span>
                      <span className="font-medium">{invitePreview.tenantName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Your role</span>
                      <Badge variant="secondary" className="capitalize">
                        {invitePreview.role}
                      </Badge>
                    </div>
                    {invitePreview.expiresAt && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-muted-foreground">Expires</span>
                        <span className="text-sm flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(invitePreview.expiresAt).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                  </div>

                  {directInviteError && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>{directInviteError}</AlertDescription>
                    </Alert>
                  )}

                  {!isSignedIn ? (
                    <div className="space-y-3">
                      <Alert>
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>Sign in required</AlertTitle>
                        <AlertDescription>
                          You need to sign in or create an account to accept this invitation.
                        </AlertDescription>
                      </Alert>
                      <Button
                        onClick={() =>
                          router.push(
                            `/sign-in?redirect_url=${encodeURIComponent(`/onboarding?token=${inviteToken}`)}`,
                          )
                        }
                        className="w-full"
                        size="lg"
                      >
                        Sign in to accept
                      </Button>
                    </div>
                  ) : (
                    <Button
                      onClick={handleAcceptDirectInvite}
                      disabled={acceptingDirectInvite}
                      className="w-full"
                      size="lg"
                    >
                      {acceptingDirectInvite
                        ? 'Joining...'
                        : `Join ${invitePreview.tenantName}`}
                    </Button>
                  )}
                </>
              ) : (
                <>
                  {/* Invalid invitation */}
                  <InviteErrorState
                    status={invitePreview?.status}
                    message={invitePreview?.message}
                    tenantName={invitePreview?.tenantName}
                  />
                </>
              )}
            </CardContent>
            {!previewLoading && (
              <CardFooter>
                <Button
                  variant="outline"
                  onClick={() => setStep('welcome')}
                  disabled={acceptingDirectInvite}
                  className="w-full"
                >
                  {invitePreview?.valid ? 'Skip for now' : 'Create your own workspace'}
                </Button>
              </CardFooter>
            )}
          </Card>
        )}

        {/* Pending Invites Step (from API) */}
        {step === 'pending-invites' && (
          <Card className="border-0 shadow-2xl">
            <CardHeader className="space-y-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                <Mail className="h-8 w-8 text-primary" />
              </div>
              <div>
                <CardTitle className="text-2xl">Pending invitations</CardTitle>
                <CardDescription className="mt-2">
                  You've been invited to join the following workspaces.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {pendingInvites.map((invite) => (
                <div
                  key={invite.inviteId}
                  className="flex items-center justify-between rounded-lg border p-4"
                >
                  <div className="space-y-1">
                    <p className="font-medium">{invite.tenantName}</p>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="text-xs capitalize">
                        {invite.role}
                      </Badge>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Expires {new Date(invite.expiresAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleAcceptInvite(invite.inviteId, invite.token)}
                    disabled={loading}
                  >
                    {loading ? 'Joining...' : 'Join'}
                  </Button>
                </div>
              ))}
            </CardContent>
            <CardFooter>
              <Button
                variant="outline"
                onClick={() => setStep('welcome')}
                disabled={loading}
                className="w-full"
              >
                Back
              </Button>
            </CardFooter>
          </Card>
        )}

        {/* Success Step */}
        {step === 'success' && createdTenant && (
          <Card className="border-0 shadow-2xl">
            <CardHeader className="space-y-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/20">
                <CheckCircle2 className="h-8 w-8 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <CardTitle className="text-2xl">You're all set!</CardTitle>
                <CardDescription className="mt-2">
                  {createdTenant.role === 'owner'
                    ? `Your workspace "${createdTenant.name}" has been created.`
                    : `You've joined "${createdTenant.name}" as a ${createdTenant.role}.`}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <Button onClick={handleContinue} className="w-full" size="lg">
                Go to Console
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/**
 * Component to display invite error states with appropriate messaging.
 */
function InviteErrorState({
  status,
  message,
  tenantName,
}: {
  status?: 'pending' | 'accepted' | 'expired' | 'revoked';
  message?: string;
  tenantName?: string;
}) {
  const configs = {
    accepted: {
      icon: CheckCircle2,
      iconColor: 'text-green-600 dark:text-green-400',
      bgColor: 'bg-green-100 dark:bg-green-900/20',
      title: 'Already accepted',
      description: tenantName
        ? `You've already accepted the invitation to ${tenantName}. Go to console to access it.`
        : 'This invitation has already been accepted.',
    },
    pending: {
      icon: Clock,
      iconColor: 'text-muted-foreground',
      bgColor: 'bg-muted',
      title: 'Pending invitation',
      description:
        'This invitation is pending. Please accept it from your workspace dashboard or request a new link if it appears invalid.',
    },
    expired: {
      icon: Clock,
      iconColor: 'text-amber-600 dark:text-amber-400',
      bgColor: 'bg-amber-100 dark:bg-amber-900/20',
      title: 'Invitation expired',
      description: tenantName
        ? `The invitation to ${tenantName} has expired. Please ask the workspace admin to send a new invitation.`
        : 'This invitation has expired. Please ask for a new invitation.',
    },
    revoked: {
      icon: XCircle,
      iconColor: 'text-red-600 dark:text-red-400',
      bgColor: 'bg-red-100 dark:bg-red-900/20',
      title: 'Invitation revoked',
      description: tenantName
        ? `The invitation to ${tenantName} has been revoked by a workspace admin.`
        : 'This invitation has been revoked.',
    },
    default: {
      icon: ShieldAlert,
      iconColor: 'text-muted-foreground',
      bgColor: 'bg-muted',
      title: 'Invalid invitation',
      description: message || 'This invitation link is invalid or has expired.',
    },
  };

  const config = configs[status ?? 'default'] ?? configs.default;
  const Icon = config.icon;

  return (
    <div className="text-center space-y-4">
      <div
        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${config.bgColor}`}
      >
        <Icon className={`h-6 w-6 ${config.iconColor}`} />
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">{config.title}</h3>
        <p className="text-sm text-muted-foreground">{config.description}</p>
      </div>
    </div>
  );
}
