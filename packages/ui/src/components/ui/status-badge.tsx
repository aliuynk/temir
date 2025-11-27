import { cva, type VariantProps } from 'class-variance-authority';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import * as React from 'react';

import { cn } from '../../utils';

const statusBadgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-secondary text-secondary-foreground',
        pending: 'bg-muted text-muted-foreground',
        running: 'bg-info/10 text-info border border-info/20',
        success: 'bg-success/10 text-success border border-success/20',
        failed: 'bg-destructive/10 text-destructive border border-destructive/20',
        cancelled: 'bg-muted text-muted-foreground border border-border',
        refunded: 'bg-warning/10 text-warning border border-warning/20',
        warning: 'bg-warning/10 text-warning border border-warning/20',
        info: 'bg-info/10 text-info border border-info/20',
      },
      size: {
        sm: 'text-2xs px-2 py-0.5',
        default: 'text-xs px-2.5 py-0.5',
        lg: 'text-sm px-3 py-1',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

const iconSizes = {
  sm: 'h-3 w-3',
  default: 'h-3.5 w-3.5',
  lg: 'h-4 w-4',
};

interface StatusBadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof statusBadgeVariants> {
  /** Show icon */
  showIcon?: boolean;
  /** Custom icon override */
  icon?: LucideIcon;
  /** Animate the icon (for running state) */
  animate?: boolean;
}

const StatusBadge = React.forwardRef<HTMLSpanElement, StatusBadgeProps>(
  (
    {
      className,
      variant = 'default',
      size = 'default',
      showIcon = true,
      icon: CustomIcon,
      animate = false,
      children,
      ...props
    },
    ref
  ) => {
    const iconMap: Record<string, LucideIcon> = {
      default: Circle,
      pending: Clock,
      running: Loader2,
      success: CheckCircle2,
      failed: XCircle,
      cancelled: Ban,
      refunded: RefreshCw,
      warning: AlertCircle,
      info: Circle,
    };

    const Icon = CustomIcon || iconMap[variant || 'default'];
    const iconSize = iconSizes[size || 'default'];
    const shouldAnimate = animate || variant === 'running';

    return (
      <span
        ref={ref}
        className={cn(statusBadgeVariants({ variant, size }), className)}
        {...props}
      >
        {showIcon && Icon && (
          <Icon
            className={cn(
              iconSize,
              shouldAnimate && 'animate-spin'
            )}
          />
        )}
        {children}
      </span>
    );
  }
);
StatusBadge.displayName = 'StatusBadge';

// Run status badge with automatic variant mapping
type RunStatus =
  | 'pending'
  | 'pending_payment'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'timed_out';

interface RunStatusBadgeProps extends Omit<StatusBadgeProps, 'variant' | 'children'> {
  status: RunStatus;
  /** Show status text */
  showText?: boolean;
}

const statusVariantMap: Record<RunStatus, VariantProps<typeof statusBadgeVariants>['variant']> = {
  pending: 'pending',
  pending_payment: 'warning',
  running: 'running',
  succeeded: 'success',
  failed: 'failed',
  cancelled: 'cancelled',
  refunded: 'refunded',
  timed_out: 'failed',
};

const statusTextMap: Record<RunStatus, string> = {
  pending: 'Pending',
  pending_payment: 'Awaiting Payment',
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  timed_out: 'Timed Out',
};

const RunStatusBadge = React.forwardRef<HTMLSpanElement, RunStatusBadgeProps>(
  ({ status, showText = true, ...props }, ref) => {
    return (
      <StatusBadge
        ref={ref}
        variant={statusVariantMap[status]}
        {...props}
      >
        {showText && statusTextMap[status]}
      </StatusBadge>
    );
  }
);
RunStatusBadge.displayName = 'RunStatusBadge';

// Dot indicator for minimal status display
interface StatusDotProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: VariantProps<typeof statusBadgeVariants>['variant'];
  pulse?: boolean;
}

const statusDotColors: Record<string, string> = {
  default: 'bg-muted-foreground',
  pending: 'bg-muted-foreground',
  running: 'bg-info',
  success: 'bg-success',
  failed: 'bg-destructive',
  cancelled: 'bg-muted-foreground',
  refunded: 'bg-warning',
  warning: 'bg-warning',
  info: 'bg-info',
};

const StatusDot = React.forwardRef<HTMLSpanElement, StatusDotProps>(
  ({ variant = 'default', pulse = false, className, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(
          'inline-block h-2 w-2 rounded-full',
          statusDotColors[variant || 'default'],
          pulse && 'animate-pulse',
          className
        )}
        {...props}
      />
    );
  }
);
StatusDot.displayName = 'StatusDot';

export {
  RunStatusBadge,
  StatusBadge,
  statusBadgeVariants,
  StatusDot,
  type RunStatus,
};

