# File Uploads with Presigned URLs

Status: Active  
Owner: Platform

This document describes the file upload system using presigned URLs for direct-to-storage uploads, enabling scalable and secure file handling.

## Overview

The file upload system enables helpers to accept file inputs (PDFs, images, documents) without streaming files through the API server. Key benefits:

- **Scalability** - Files go directly to S3, not through API server
- **Speed** - Direct S3 upload is faster than proxying
- **Security** - Tenant-scoped storage, SHA-256 integrity hashes
- **Cost** - Reduced API server bandwidth and CPU

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        File Upload Flow                                  │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────┐        ┌─────────────┐        ┌─────────────────┐          │
│  │ Client  │───────►│ API Server  │───────►│ S3-Compatible   │          │
│  │         │        │             │        │ Storage         │          │
│  └────┬────┘        └──────┬──────┘        └────────┬────────┘          │
│       │                    │                        │                    │
│  1. POST /uploads/presign  2. Generate presigned    │                    │
│     {filename, mimeType}      PUT URL               │                    │
│       │◄───────────────────┘                        │                    │
│       │  {presignedUrl, uploadId}                   │                    │
│       │                                             │                    │
│  3. PUT <presignedUrl>  ────────────────────────────►                    │
│     <file binary>                                   │                    │
│       │                                             │                    │
│  4. POST /uploads/:id/confirm                       │                    │
│       │◄─────────── 5. Verify file exists           │                    │
│       │             Compute SHA-256                 │                    │
│       │             Return file reference           │                    │
│       │                                             │                    │
│  6. POST /runs                                      │                    │
│     inputs: { "file": "upload:upl_xxx" }           │                    │
│       │                                             │                    │
│       ▼                                             │                    │
│   Run created with file reference                   │                    │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

## API Endpoints

### 1. Create Presigned URL

```
POST /v1/uploads/presign
Authorization: Bearer <token>
Content-Type: application/json

{
  "tenantId": "tenant_xxx",
  "filename": "invoice.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 102400,
  "inputName": "invoice"  // Optional: manifest input name
}
```

Response:

```json
{
  "uploadId": "upl_abc123",
  "presignedUrl": "https://s3.amazonaws.com/bucket/...",
  "expiresAt": "2024-01-15T10:05:00Z",
  "storageKey": "uploads/tenant_xxx/upl_abc123/invoice.pdf",
  "maxSizeBytes": 536870912
}
```

### 2. Upload to S3

```
PUT <presignedUrl>
Content-Type: application/pdf
Content-Length: 102400

<file binary data>
```

### 3. Confirm Upload

```
POST /v1/uploads/{uploadId}/confirm?tenantId=tenant_xxx
Authorization: Bearer <token>
```

Response:

```json
{
  "uploadId": "upl_abc123",
  "tenantId": "tenant_xxx",
  "filename": "invoice.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 102400,
  "status": "ready",
  "sha256Hash": "a1b2c3d4e5f6...",
  "createdAt": "2024-01-15T10:00:00Z",
  "confirmedAt": "2024-01-15T10:00:30Z"
}
```

### 4. Get Download URL

```
GET /v1/uploads/{uploadId}/download?tenantId=tenant_xxx
Authorization: Bearer <token>
```

Response:

```json
{
  "url": "https://s3.amazonaws.com/bucket/...?X-Amz-Signature=...",
  "expiresAt": "2024-01-15T11:00:00Z"
}
```

### 5. Use in Run Inputs

```
POST /v1/runs
Authorization: Bearer <token>
Content-Type: application/json

{
  "tenantId": "tenant_xxx",
  "installId": "inst_xxx",
  "helperId": "invoice-processor",
  "helperVersion": "1.0.0",
  "surface": "console",
  "priceMinor": 25,
  "inputs": {
    "invoice": "upload:upl_abc123"
  }
}
```

The `upload:` prefix tells the API to resolve the file reference.

## Storage Structure

```
s3://temir-uploads/
├── uploads/
│   └── {tenantId}/
│       └── {uploadId}/
│           └── {sanitized_filename}
└── outputs/
    └── {tenantId}/
        └── {runId}/
            └── {outputName}/
                └── {filename}
```

## File Reference Format

When files are passed to helpers, they include:

```typescript
interface FileReference {
  uploadId: string; // "upl_abc123"
  filename: string; // "invoice.pdf"
  mimeType: string; // "application/pdf"
  sizeBytes: number; // 102400
  sha256Hash: string; // "a1b2c3d4..."
  presignedUrl?: string; // Download URL (1hr expiry)
}
```

## Receipt Handling

In receipts, file inputs are redacted:

```json
{
  "inputs": {
    "invoice": {
      "hash": "sha256:a1b2c3d4...",
      "redacted": true
    },
    "mode": "detailed"
  }
}
```

## Client Usage

### React Hook (Single File)

```tsx
import { useFileUpload } from '@/features/uploads';

function FileInput() {
  const { status, progress, upload, result, error } = useFileUpload({
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL!,
    tenantId: 'tenant_xxx',
    getAuthToken: () => clerk.session?.getToken(),
    maxSizeBytes: 100 * 1024 * 1024, // 100 MB
    allowedMimeTypes: ['application/pdf', 'image/*'],
    onProgress: (p) => console.log(`${p.percentage}%`),
    onComplete: (result) => console.log('Uploaded:', result.uploadId),
  });

  const handleChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await upload(file);
    }
  };

  return (
    <div>
      <input type="file" onChange={handleChange} disabled={status !== 'idle'} />
      {progress && <progress value={progress.percentage} max={100} />}
      {error && <p className="text-red-500">{error}</p>}
      {result && <p className="text-green-500">Upload complete: {result.uploadId}</p>}
    </div>
  );
}
```

### React Hook (Multiple Files)

```tsx
import { useMultiFileUpload } from '@/features/uploads';

function MultiFileInput() {
  const { uploads, uploadFiles, cancelAll } = useMultiFileUpload({
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL!,
    tenantId: 'tenant_xxx',
    getAuthToken: () => clerk.session?.getToken(),
  });

  const handleChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const results = await uploadFiles(e.target.files);
      console.log('Uploaded:', results.length, 'files');
    }
  };

  return (
    <div>
      <input type="file" multiple onChange={handleChange} />
      {Array.from(uploads.entries()).map(([key, upload]) => (
        <div key={key}>
          {key}: {upload.status} {upload.progress?.percentage}%
        </div>
      ))}
    </div>
  );
}
```

## Security

### Tenant Isolation

- All uploads are scoped to a tenant
- Storage keys include tenant ID
- Access requires valid tenant membership

### Integrity

- SHA-256 hash computed on confirmation
- Hash stored in database and included in receipts
- Hash can be verified by hosts before processing

### Expiry

- Presigned URLs expire in 5 minutes (configurable)
- Pending uploads expire after 24 hours
- Expired uploads are cleaned up automatically

### Size Limits

- Default max: 512 MB
- Configurable per helper via manifest

## Configuration

Environment variables:

```bash
# S3 Configuration
S3_BUCKET=temir-uploads
S3_REGION=us-east-1
S3_ENDPOINT=                    # For S3-compatible services
S3_FORCE_PATH_STYLE=false       # For MinIO
S3_ACCESS_KEY_ID=               # If not using IAM roles
S3_SECRET_ACCESS_KEY=           # If not using IAM roles
```

For local development with MinIO:

```bash
S3_ENDPOINT=http://localhost:9000
S3_FORCE_PATH_STYLE=true
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
```

## Allowed MIME Types

Default allowed types:

**Documents:**

- `application/pdf`
- `application/msword` (doc)
- `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (docx)
- `application/vnd.ms-excel` (xls)
- `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (xlsx)
- `text/plain`, `text/csv`, `text/markdown`
- `application/json`, `application/xml`

**Images:**

- `image/jpeg`, `image/png`, `image/gif`, `image/webp`
- `image/svg+xml`, `image/tiff`

**Audio/Video:**

- `audio/mpeg`, `audio/wav`, `audio/ogg`
- `video/mp4`, `video/webm`

**Archives:**

- `application/zip`, `application/gzip`

## Database Schema

```sql
CREATE TABLE app_control.uploads (
  upload_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  created_by_user_id TEXT,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  storage_bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  storage_region TEXT,
  sha256_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  run_id TEXT,
  input_name TEXT,
  presign_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
```

## Error Handling

| Status    | Error                         | Action            |
| --------- | ----------------------------- | ----------------- |
| `pending` | Presigned URL expired         | Create new upload |
| `pending` | File not in S3                | Re-upload file    |
| `ready`   | Cannot delete (linked to run) | Contact support   |

## Cleanup

Automatic cleanup runs periodically:

1. Find uploads where `status = 'pending'` AND `presign_expires_at < NOW() - 24h`
2. Mark as `expired`
3. Delete S3 objects
4. Log for audit

## Monitoring

Key metrics:

- `uploads_created_total` - Presigned URLs issued
- `uploads_confirmed_total` - Successfully confirmed
- `uploads_expired_total` - Expired pending uploads
- `uploads_size_bytes` - Histogram of file sizes
- `uploads_duration_seconds` - Time from presign to confirm
