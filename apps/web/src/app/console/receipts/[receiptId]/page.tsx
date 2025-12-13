'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@ac/ui';
import { useAuthStore } from '@/stores';
import { useReceipt } from '@/features/console/hooks/use-receipts';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Key,
  Loader2,
  XCircle,
  Copy,
  Check,
} from 'lucide-react';
import { useState } from 'react';

const rawApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const normalizedApiBaseUrl = rawApiBaseUrl.replace(/\/$/, '');
const apiBaseUrl = normalizedApiBaseUrl.endsWith('/v1')
  ? normalizedApiBaseUrl.slice(0, -3)
  : normalizedApiBaseUrl;
const receiptsJwksUrl = `${apiBaseUrl}/v1/.well-known/receipts-jwks.json`;

// ============================================================================
// JSON Viewer Component
// ============================================================================

interface JsonViewerProps {
  data: unknown;
  initialExpanded?: boolean;
}

function JsonViewer({ data, initialExpanded = true }: JsonViewerProps) {
  return (
    <pre className="bg-muted/50 rounded-lg p-4 overflow-auto text-sm font-mono max-h-[600px]">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

// ============================================================================
// Copy Button
// ============================================================================

function CopyButton({ text, className }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button variant="ghost" size="icon" className={className} onClick={handleCopy}>
      {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
    </Button>
  );
}

// ============================================================================
// Signature Verification Component
// ============================================================================

interface SignatureVerificationProps {
  signature: {
    alg?: string;
    kid?: string;
    jws?: string;
  } | null;
  verification?: {
    verified?: boolean;
    reason?: string;
  } | null;
}

function SignatureVerification({ signature, verification }: SignatureVerificationProps) {
  if (!signature) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <XCircle className="h-12 w-12 text-muted-foreground/50 mb-4" />
          <h3 className="text-lg font-semibold">No Signature</h3>
          <p className="text-muted-foreground mt-1">
            This receipt was not cryptographically signed.
          </p>
        </CardContent>
      </Card>
    );
  }

  const isVerified = Boolean(verification?.verified);
  const isInvalid = verification != null && !verification.verified;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Key className="h-5 w-5" />
          Cryptographic Signature
        </CardTitle>
        <CardDescription>
          This receipt is signed using JWS (JSON Web Signature) for tamper-proof verification.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Verification Status */}
        {isVerified ? (
          <div className="flex items-center gap-3 p-4 bg-success/10 rounded-lg border border-success/20">
            <CheckCircle2 className="h-6 w-6 text-success" />
            <div>
              <p className="font-semibold text-success">Signature Verified</p>
              <p className="text-sm text-muted-foreground">
                The signed payload matches the stored receipt JSON.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 p-4 bg-destructive/10 rounded-lg border border-destructive/20">
            <XCircle className="h-6 w-6 text-destructive" />
            <div>
              <p className="font-semibold text-destructive">
                {isInvalid ? 'Signature Invalid' : 'Signature Unverified'}
              </p>
              <p className="text-sm text-muted-foreground">
                {isInvalid
                  ? `Verification failed (${verification?.reason ?? 'unknown_error'}).`
                  : 'No verification result is available.'}
              </p>
            </div>
          </div>
        )}

        {/* Signature Details */}
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <div>
              <p className="text-sm font-medium">Algorithm</p>
              <p className="text-sm text-muted-foreground font-mono">{signature.alg ?? '-'}</p>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Key ID</p>
              <p className="text-sm text-muted-foreground font-mono truncate">
                {signature.kid ?? '-'}
              </p>
            </div>
            <CopyButton text={signature.kid ?? ''} className="ml-2" />
          </div>

          <div className="p-3 bg-muted/50 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium">JWS Signature</p>
              <CopyButton text={signature.jws ?? ''} />
            </div>
            <p className="text-xs text-muted-foreground font-mono break-all">
              {signature.jws ?? ''}
            </p>
          </div>
        </div>

        {/* Verification Link */}
        <div className="pt-2">
          <Button variant="outline" className="w-full" asChild>
            <a href={receiptsJwksUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              View Public Keys (JWKS)
            </a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Page Component
// ============================================================================

export default function ReceiptDetailPage() {
  const { receiptId } = useParams<{ receiptId: string }>();
  const { isSignedIn } = useAuth();
  const { currentTenant } = useAuthStore();

  const { data: receipt, isLoading, error } = useReceipt(receiptId);

  if (!isSignedIn || !currentTenant) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <FileText className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Welcome to Agent Commons</h2>
        <p className="text-muted-foreground mt-2">
          Please sign in and select a workspace to view this receipt.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign In</Link>
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="ml-2 text-muted-foreground">Loading receipt...</span>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <XCircle className="h-16 w-16 text-destructive/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Receipt Not Found</h2>
        <p className="text-muted-foreground mt-2">{error?.message || 'This receipt does not exist.'}</p>
        <Button asChild className="mt-6">
          <Link href="/console/receipts">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Receipts
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Receipt ${receipt.receiptId?.slice(0, 8) ?? ''}...`}
        description="Detailed view of a cryptographically signed execution receipt."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link href="/console/receipts">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Receipts
              </Link>
            </Button>
            {receipt.pdfUrl && (
              <Button asChild>
                <a href={receipt.pdfUrl} target="_blank" rel="noopener noreferrer">
                  <Download className="mr-2 h-4 w-4" />
                  Download PDF
                </a>
              </Button>
            )}
          </div>
        }
      />

      {/* Summary */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Receipt ID</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-sm truncate">{receipt.receiptId ?? ''}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Run ID</CardDescription>
          </CardHeader>
          <CardContent>
            {receipt.runId ? (
              <Link
                href={`/console/runs/${receipt.runId}`}
                className="font-mono text-sm text-primary hover:underline"
              >
                {receipt.runId.slice(0, 12)}...
              </Link>
            ) : (
              <span className="text-sm text-muted-foreground">--</span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Host ID</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-sm truncate">{receipt.hostId ?? ''}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Created At</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm">
              {receipt.createdAt
                ? new Date(receipt.createdAt).toLocaleString()
                : '--'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Receipt Data */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Receipt Data</CardTitle>
            <CardDescription>
              The complete JSON payload of the receipt including execution metadata.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="formatted">
              <TabsList className="mb-4">
                <TabsTrigger value="formatted">Formatted</TabsTrigger>
                <TabsTrigger value="raw">Raw JSON</TabsTrigger>
              </TabsList>
              <TabsContent value="formatted">
                <JsonViewer data={receipt.json} />
              </TabsContent>
              <TabsContent value="raw">
                <div className="relative">
                  <pre className="bg-muted/50 rounded-lg p-4 overflow-auto text-xs font-mono max-h-[600px]">
                    {JSON.stringify(receipt.json)}
                  </pre>
                  <CopyButton
                    text={JSON.stringify(receipt.json)}
                    className="absolute top-2 right-2"
                  />
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Signature Verification */}
        <div className="lg:col-span-1">
          <SignatureVerification
            signature={receipt.signature ?? null}
            verification={receipt.verification ?? null}
          />
        </div>
      </div>

      {/* Related Links */}
      <Card>
        <CardHeader>
          <CardTitle>Related Resources</CardTitle>
          <CardDescription>Quick links to related data.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" asChild>
              <Link href={`/console/runs/${receipt.runId}`}>
                <FileText className="mr-2 h-4 w-4" />
                View Run Details
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a href={receiptsJwksUrl} target="_blank" rel="noopener noreferrer">
                <Key className="mr-2 h-4 w-4" />
                Public Keys (JWKS)
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
