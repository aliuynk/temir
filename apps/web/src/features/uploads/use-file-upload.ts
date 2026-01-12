import { useCallback, useRef, useState } from 'react';

/**
 * Upload status.
 */
export type UploadStatus = 'idle' | 'requesting' | 'uploading' | 'confirming' | 'ready' | 'error';

/**
 * Upload progress info.
 */
export interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
}

/**
 * File upload result.
 */
export interface UploadResult {
  uploadId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash?: string;
}

/**
 * Presigned URL response from API.
 */
interface PresignResponse {
  uploadId: string;
  presignedUrl: string;
  expiresAt: string;
  storageKey: string;
  maxSizeBytes: number;
}

/**
 * Options for useFileUpload hook.
 */
export interface UseFileUploadOptions {
  /**
   * Base URL for the API.
   */
  apiBaseUrl: string;

  /**
   * Tenant ID for ownership.
   */
  tenantId: string;

  /**
   * Function to get auth token.
   */
  getAuthToken: () => Promise<string | null | undefined>;

  /**
   * Optional: Maximum file size in bytes.
   */
  maxSizeBytes?: number;

  /**
   * Optional: Allowed MIME types.
   */
  allowedMimeTypes?: string[];

  /**
   * Callback on upload progress.
   */
  onProgress?: (progress: UploadProgress) => void;

  /**
   * Callback on upload complete.
   */
  onComplete?: (result: UploadResult) => void;

  /**
   * Callback on error.
   */
  onError?: (error: Error) => void;
}

/**
 * Return type for useFileUpload hook.
 */
export interface UseFileUploadResult {
  /**
   * Current upload status.
   */
  status: UploadStatus;

  /**
   * Upload progress (0-100).
   */
  progress: UploadProgress | null;

  /**
   * Error message if status is 'error'.
   */
  error: string | null;

  /**
   * Upload result if status is 'ready'.
   */
  result: UploadResult | null;

  /**
   * Start uploading a file.
   */
  upload: (file: File) => Promise<UploadResult | null>;

  /**
   * Cancel current upload.
   */
  cancel: () => void;

  /**
   * Reset state to idle.
   */
  reset: () => void;
}

/**
 * Default maximum file size (100 MB).
 */
const DEFAULT_MAX_SIZE = 100 * 1024 * 1024;

/**
 * Hook for uploading files via presigned URLs.
 *
 * Workflow:
 * 1. Requests a presigned URL from the API
 * 2. Uploads file directly to S3
 * 3. Confirms the upload with the API
 * 4. Returns file reference for use in run inputs
 *
 * @example
 * ```tsx
 * const { status, progress, upload, result } = useFileUpload({
 *   apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL!,
 *   tenantId: 'tenant_xxx',
 *   getAuthToken: () => clerk.session?.getToken(),
 *   onComplete: (result) => {
 *     console.log('Uploaded:', result.uploadId);
 *   },
 * });
 *
 * const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
 *   const file = e.target.files?.[0];
 *   if (file) {
 *     await upload(file);
 *   }
 * };
 * ```
 */
export function useFileUpload(options: UseFileUploadOptions): UseFileUploadResult {
  const {
    apiBaseUrl,
    tenantId,
    getAuthToken,
    maxSizeBytes = DEFAULT_MAX_SIZE,
    allowedMimeTypes,
    onProgress,
    onComplete,
    onError,
  } = options;

  const [status, setStatus] = useState<UploadStatus>('idle');
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const reset = useCallback(() => {
    setStatus('idle');
    setProgress(null);
    setError(null);
    setResult(null);
  }, []);

  const cancel = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
    }
    reset();
  }, [reset]);

  const upload = useCallback(
    async (file: File): Promise<UploadResult | null> => {
      reset();

      // Validate file size
      if (file.size > maxSizeBytes) {
        const errorMsg = `File size ${formatBytes(file.size)} exceeds maximum ${formatBytes(maxSizeBytes)}`;
        setError(errorMsg);
        setStatus('error');
        onError?.(new Error(errorMsg));
        return null;
      }

      // Validate MIME type
      if (allowedMimeTypes && !allowedMimeTypes.includes(file.type)) {
        const errorMsg = `File type ${file.type} is not allowed`;
        setError(errorMsg);
        setStatus('error');
        onError?.(new Error(errorMsg));
        return null;
      }

      try {
        // Step 1: Request presigned URL
        setStatus('requesting');
        abortControllerRef.current = new AbortController();

        const token = await getAuthToken();
        const headers: HeadersInit = {
          'Content-Type': 'application/json',
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const presignResponse = await fetch(`${apiBaseUrl}/uploads/presign`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            tenantId,
            filename: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
          }),
          signal: abortControllerRef.current.signal,
        });

        if (!presignResponse.ok) {
          const errorData = await presignResponse.json().catch(() => ({}));
          throw new Error(
            errorData.message || `Failed to get presigned URL: ${presignResponse.status}`,
          );
        }

        const presign: PresignResponse = await presignResponse.json();

        // Step 2: Upload file to S3
        setStatus('uploading');
        setProgress({ loaded: 0, total: file.size, percentage: 0 });

        await uploadToS3(presign.presignedUrl, file, (loaded) => {
          const prog = {
            loaded,
            total: file.size,
            percentage: Math.round((loaded / file.size) * 100),
          };
          setProgress(prog);
          onProgress?.(prog);
        });

        setProgress({ loaded: file.size, total: file.size, percentage: 100 });

        // Step 3: Confirm upload
        setStatus('confirming');

        const confirmResponse = await fetch(
          `${apiBaseUrl}/uploads/${presign.uploadId}/confirm?tenantId=${tenantId}`,
          {
            method: 'POST',
            headers,
            signal: abortControllerRef.current.signal,
          },
        );

        if (!confirmResponse.ok) {
          const errorData = await confirmResponse.json().catch(() => ({}));
          throw new Error(
            errorData.message || `Failed to confirm upload: ${confirmResponse.status}`,
          );
        }

        const confirmed = await confirmResponse.json();

        // Success!
        const uploadResult: UploadResult = {
          uploadId: confirmed.uploadId,
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          sha256Hash: confirmed.sha256Hash,
        };

        setResult(uploadResult);
        setStatus('ready');
        onComplete?.(uploadResult);

        return uploadResult;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          // Cancelled by user
          reset();
          return null;
        }

        const errorMsg = err instanceof Error ? err.message : 'Upload failed';
        setError(errorMsg);
        setStatus('error');
        onError?.(err instanceof Error ? err : new Error(errorMsg));
        return null;
      } finally {
        abortControllerRef.current = null;
        xhrRef.current = null;
      }
    },
    [
      apiBaseUrl,
      tenantId,
      getAuthToken,
      maxSizeBytes,
      allowedMimeTypes,
      onProgress,
      onComplete,
      onError,
      reset,
    ],
  );

  return {
    status,
    progress,
    error,
    result,
    upload,
    cancel,
    reset,
  };
}

/**
 * Upload file to S3 using presigned URL with progress tracking.
 */
function uploadToS3(
  presignedUrl: string,
  file: File,
  onProgress: (loaded: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        onProgress(e.loaded);
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`S3 upload failed: ${xhr.status}`));
      }
    });

    xhr.addEventListener('error', () => {
      reject(new Error('Network error during upload'));
    });

    xhr.addEventListener('abort', () => {
      reject(new Error('Upload aborted'));
    });

    xhr.open('PUT', presignedUrl);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.send(file);
  });
}

/**
 * Format bytes to human-readable string.
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Hook for multiple file uploads.
 */
export interface UseMultiFileUploadResult {
  uploads: Map<
    string,
    {
      status: UploadStatus;
      progress: UploadProgress | null;
      result: UploadResult | null;
      error: string | null;
    }
  >;
  uploadFiles: (files: FileList | File[]) => Promise<UploadResult[]>;
  cancelAll: () => void;
  reset: () => void;
}

export function useMultiFileUpload(
  options: Omit<UseFileUploadOptions, 'onProgress' | 'onComplete' | 'onError'>,
): UseMultiFileUploadResult {
  const [uploads, setUploads] = useState<
    Map<
      string,
      {
        status: UploadStatus;
        progress: UploadProgress | null;
        result: UploadResult | null;
        error: string | null;
      }
    >
  >(new Map());

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const reset = useCallback(() => {
    setUploads(new Map());
    abortControllersRef.current.clear();
  }, []);

  const cancelAll = useCallback(() => {
    abortControllersRef.current.forEach((controller) => controller.abort());
    reset();
  }, [reset]);

  const uploadFiles = useCallback(
    async (files: FileList | File[]): Promise<UploadResult[]> => {
      const fileArray = Array.from(files);
      const results: UploadResult[] = [];

      // Initialize state for all files
      const initial = new Map<
        string,
        {
          status: UploadStatus;
          progress: UploadProgress | null;
          result: UploadResult | null;
          error: string | null;
        }
      >();
      fileArray.forEach((file, index) => {
        initial.set(`${file.name}-${index}`, {
          status: 'idle',
          progress: null,
          result: null,
          error: null,
        });
      });
      setUploads(initial);

      // Upload files in parallel (with concurrency limit)
      const CONCURRENCY = 3;
      const chunks: File[][] = [];
      for (let i = 0; i < fileArray.length; i += CONCURRENCY) {
        chunks.push(fileArray.slice(i, i + CONCURRENCY));
      }

      for (const chunk of chunks) {
        const chunkResults = await Promise.all(
          chunk.map(async (file, index) => {
            const key = `${file.name}-${fileArray.indexOf(file)}`;

            const updateState = (
              update: Partial<{
                status: UploadStatus;
                progress: UploadProgress | null;
                result: UploadResult | null;
                error: string | null;
              }>,
            ) => {
              setUploads((prev) => {
                const next = new Map(prev);
                const current = next.get(key);
                if (current) {
                  next.set(key, { ...current, ...update });
                }
                return next;
              });
            };

            try {
              updateState({ status: 'requesting' });

              const token = await options.getAuthToken();
              const headers: HeadersInit = { 'Content-Type': 'application/json' };
              if (token) headers['Authorization'] = `Bearer ${token}`;

              const controller = new AbortController();
              abortControllersRef.current.set(key, controller);

              const presignRes = await fetch(`${options.apiBaseUrl}/uploads/presign`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  tenantId: options.tenantId,
                  filename: file.name,
                  mimeType: file.type || 'application/octet-stream',
                  sizeBytes: file.size,
                }),
                signal: controller.signal,
              });

              if (!presignRes.ok) throw new Error('Failed to get presigned URL');
              const presign: PresignResponse = await presignRes.json();

              updateState({
                status: 'uploading',
                progress: { loaded: 0, total: file.size, percentage: 0 },
              });

              await uploadToS3(presign.presignedUrl, file, (loaded) => {
                updateState({
                  progress: {
                    loaded,
                    total: file.size,
                    percentage: Math.round((loaded / file.size) * 100),
                  },
                });
              });

              updateState({ status: 'confirming' });

              const confirmRes = await fetch(
                `${options.apiBaseUrl}/uploads/${presign.uploadId}/confirm?tenantId=${options.tenantId}`,
                { method: 'POST', headers, signal: controller.signal },
              );

              if (!confirmRes.ok) throw new Error('Failed to confirm upload');
              const confirmed = await confirmRes.json();

              const result: UploadResult = {
                uploadId: confirmed.uploadId,
                filename: file.name,
                mimeType: file.type,
                sizeBytes: file.size,
                sha256Hash: confirmed.sha256Hash,
              };

              updateState({ status: 'ready', result });
              return result;
            } catch (err) {
              const errorMsg = err instanceof Error ? err.message : 'Upload failed';
              updateState({ status: 'error', error: errorMsg });
              return null;
            }
          }),
        );

        results.push(...chunkResults.filter((r): r is UploadResult => r !== null));
      }

      return results;
    },
    [options],
  );

  return {
    uploads,
    uploadFiles,
    cancelAll,
    reset,
  };
}
