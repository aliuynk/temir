'use client';

import { toast as sonnerToast } from 'sonner';

// ============================================================================
// Progress Toast Types
// ============================================================================

type ToastStatus = 'loading' | 'success' | 'error' | 'warning';

interface ProgressToastOptions {
    /** Initial message to show */
    loadingMessage?: string;
    /** Message on success */
    successMessage?: string;
    /** Message on error */
    errorMessage?: string;
    /** Duration before auto-dismiss (ms) */
    duration?: number;
}

interface ProgressToastController {
    /** Update toast to success state */
    success: (message?: string) => void;
    /** Update toast to error state */
    error: (message?: string) => void;
    /** Update toast to warning state */
    warning: (message?: string) => void;
    /** Update loading message */
    loading: (message: string) => void;
    /** Dismiss the toast */
    dismiss: () => void;
    /** Toast ID for external control */
    id: string | number;
}

// ============================================================================
// Progress Toast Implementation
// ============================================================================

/**
 * Create a progress toast that can be updated as an operation progresses.
 * Useful for long-running operations like file uploads or multi-step processes.
 * 
 * @example
 * ```tsx
 * const toast = progressToast({ loadingMessage: 'Uploading file...' });
 * try {
 *   await uploadFile();
 *   toast.success('File uploaded successfully');
 * } catch (e) {
 *   toast.error('Failed to upload file');
 * }
 * ```
 */
export function progressToast(options: ProgressToastOptions = {}): ProgressToastController {
    const {
        loadingMessage = 'Processing...',
        successMessage = 'Done!',
        errorMessage = 'Something went wrong',
        duration = 4000,
    } = options;

    const id = sonnerToast.loading(loadingMessage, {
        duration: Infinity, // Don't auto-dismiss while loading
    });

    return {
        id,
        success: (message?: string) => {
            sonnerToast.success(message || successMessage, {
                id,
                duration,
            });
        },
        error: (message?: string) => {
            sonnerToast.error(message || errorMessage, {
                id,
                duration,
            });
        },
        warning: (message?: string) => {
            sonnerToast.warning(message || 'Warning', {
                id,
                duration,
            });
        },
        loading: (message: string) => {
            sonnerToast.loading(message, {
                id,
                duration: Infinity,
            });
        },
        dismiss: () => {
            sonnerToast.dismiss(id);
        },
    };
}

// ============================================================================
// Promise Toast - Stripe-style async operation handling
// ============================================================================

interface PromiseToastMessages<T> {
    loading: string;
    success: string | ((data: T) => string);
    error: string | ((error: Error) => string);
}

/**
 * Automatically manage toast state based on a Promise.
 * Shows loading state while pending, then success or error.
 * 
 * @example
 * ```tsx
 * await promiseToast(
 *   createHelper(data),
 *   {
 *     loading: 'Creating helper...',
 *     success: 'Helper created successfully',
 *     error: 'Failed to create helper',
 *   }
 * );
 * ```
 */
export async function promiseToast<T>(
    promise: Promise<T>,
    messages: PromiseToastMessages<T>
): Promise<T> {
    sonnerToast.promise(promise, {
        loading: messages.loading,
        success: (data) =>
            typeof messages.success === 'function'
                ? messages.success(data)
                : messages.success,
        error: (err) =>
            typeof messages.error === 'function'
                ? messages.error(err as Error)
                : messages.error,
    });
    return promise;
}

// ============================================================================
// Specialized Toast Helpers
// ============================================================================

/**
 * Show success toast with consistent styling
 */
export function successToast(message: string, description?: string) {
    sonnerToast.success(message, {
        description,
        duration: 4000,
    });
}

/**
 * Show error toast with consistent styling
 */
export function errorToast(message: string, description?: string) {
    sonnerToast.error(message, {
        description,
        duration: 6000, // Longer duration for errors
    });
}

/**
 * Show info toast with consistent styling
 */
export function infoToast(message: string, description?: string) {
    sonnerToast.info(message, {
        description,
        duration: 4000,
    });
}

/**
 * Show warning toast with consistent styling
 */
export function warningToast(message: string, description?: string) {
    sonnerToast.warning(message, {
        description,
        duration: 5000,
    });
}

// ============================================================================
// Action Toast - Success with optional undo action
// ============================================================================

interface ActionToastOptions {
    message: string;
    description?: string;
    actionLabel?: string;
    onAction?: () => void;
    duration?: number;
}

/**
 * Show a toast with an action button (e.g., Undo)
 * 
 * @example
 * ```tsx
 * actionToast({
 *   message: 'Item deleted',
 *   actionLabel: 'Undo',
 *   onAction: () => restoreItem(id),
 * });
 * ```
 */
export function actionToast(options: ActionToastOptions) {
    const { message, description, actionLabel = 'Undo', onAction, duration = 6000 } = options;

    sonnerToast(message, {
        description,
        duration,
        action: onAction ? {
            label: actionLabel,
            onClick: onAction,
        } : undefined,
    });
}

// ============================================================================
// Re-export base toast for flexibility
// ============================================================================

export { sonnerToast as toast };
