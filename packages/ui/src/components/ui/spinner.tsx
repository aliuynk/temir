import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import * as React from 'react';

import { cn } from '../../utils';

const spinnerVariants = cva('animate-spin text-muted-foreground', {
  variants: {
    size: {
      xs: 'h-3 w-3',
      sm: 'h-4 w-4',
      default: 'h-6 w-6',
      lg: 'h-8 w-8',
      xl: 'h-12 w-12',
    },
  },
  defaultVariants: {
    size: 'default',
  },
});

interface SpinnerProps
  extends React.HTMLAttributes<SVGSVGElement>,
    VariantProps<typeof spinnerVariants> {
  /** Screen reader label */
  label?: string;
}

const Spinner = React.forwardRef<SVGSVGElement, SpinnerProps>(
  ({ className, size, label = 'Loading...', ...props }, ref) => {
    return (
      <Loader2
        ref={ref}
        className={cn(spinnerVariants({ size }), className)}
        aria-label={label}
        {...props}
      />
    );
  }
);
Spinner.displayName = 'Spinner';

// Full-page loading spinner
interface LoadingProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Loading message */
  message?: string;
  /** Spinner size */
  size?: VariantProps<typeof spinnerVariants>['size'];
}

const Loading = React.forwardRef<HTMLDivElement, LoadingProps>(
  ({ className, message, size = 'lg', ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'flex flex-col items-center justify-center gap-4 py-12',
          className
        )}
        {...props}
      >
        <Spinner size={size} />
        {message && (
          <p className="text-sm text-muted-foreground animate-pulse-subtle">
            {message}
          </p>
        )}
      </div>
    );
  }
);
Loading.displayName = 'Loading';

// Inline loading indicator
interface LoadingInlineProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Loading message */
  message?: string;
}

const LoadingInline = React.forwardRef<HTMLSpanElement, LoadingInlineProps>(
  ({ className, message = 'Loading...', ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn('inline-flex items-center gap-2 text-sm text-muted-foreground', className)}
        {...props}
      >
        <Spinner size="sm" />
        {message}
      </span>
    );
  }
);
LoadingInline.displayName = 'LoadingInline';

// Overlay loading (for cards, sections)
interface LoadingOverlayProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Loading message */
  message?: string;
  /** Whether to show the overlay */
  loading?: boolean;
}

const LoadingOverlay = React.forwardRef<HTMLDivElement, LoadingOverlayProps>(
  ({ className, message, loading = true, children, ...props }, ref) => {
    if (!loading) return <>{children}</>;

    return (
      <div ref={ref} className={cn('relative', className)} {...props}>
        {children}
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm rounded-lg">
          <Loading message={message} size="default" />
        </div>
      </div>
    );
  }
);
LoadingOverlay.displayName = 'LoadingOverlay';

export { Loading, LoadingInline, LoadingOverlay, Spinner, spinnerVariants };

