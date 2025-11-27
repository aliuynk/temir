import { cva, type VariantProps } from 'class-variance-authority';
import { FileQuestion, Inbox, Search, type LucideIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../../utils';
import { Button } from './button';

const emptyStateVariants = cva(
  'flex flex-col items-center justify-center text-center p-8',
  {
    variants: {
      size: {
        sm: 'gap-2 py-6',
        default: 'gap-4 py-12',
        lg: 'gap-6 py-16',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
);

const iconVariants = cva(
  'text-muted-foreground',
  {
    variants: {
      size: {
        sm: 'h-8 w-8',
        default: 'h-12 w-12',
        lg: 'h-16 w-16',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
);

const titleVariants = cva(
  'font-semibold text-foreground',
  {
    variants: {
      size: {
        sm: 'text-base',
        default: 'text-lg',
        lg: 'text-xl',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
);

interface EmptyStateProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof emptyStateVariants> {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    variant?: 'default' | 'secondary' | 'outline';
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    {
      icon: Icon = Inbox,
      title,
      description,
      action,
      secondaryAction,
      size,
      className,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={cn(emptyStateVariants({ size }), className)}
        {...props}
      >
        <div className="rounded-full bg-muted p-4">
          <Icon className={cn(iconVariants({ size }))} />
        </div>
        <div className="space-y-1">
          <h3 className={cn(titleVariants({ size }))}>{title}</h3>
          {description && (
            <p className="text-sm text-muted-foreground max-w-sm">{description}</p>
          )}
        </div>
        {(action || secondaryAction) && (
          <div className="flex items-center gap-2">
            {action && (
              <Button
                variant={action.variant ?? 'default'}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            )}
            {secondaryAction && (
              <Button variant="ghost" onClick={secondaryAction.onClick}>
                {secondaryAction.label}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
);
EmptyState.displayName = 'EmptyState';

// Pre-built empty state variants
interface EmptyStateVariantProps extends Omit<EmptyStateProps, 'icon' | 'title'> {
  title?: string;
}

const EmptyStateNoResults = React.forwardRef<HTMLDivElement, EmptyStateVariantProps>(
  ({ title = 'No results found', ...props }, ref) => (
    <EmptyState
      ref={ref}
      icon={Search}
      title={title}
      description="Try adjusting your search or filter to find what you're looking for."
      {...props}
    />
  )
);
EmptyStateNoResults.displayName = 'EmptyStateNoResults';

const EmptyStateNoData = React.forwardRef<HTMLDivElement, EmptyStateVariantProps>(
  ({ title = 'No data yet', ...props }, ref) => (
    <EmptyState
      ref={ref}
      icon={Inbox}
      title={title}
      description="Get started by creating your first item."
      {...props}
    />
  )
);
EmptyStateNoData.displayName = 'EmptyStateNoData';

const EmptyStateNotFound = React.forwardRef<HTMLDivElement, EmptyStateVariantProps>(
  ({ title = 'Page not found', ...props }, ref) => (
    <EmptyState
      ref={ref}
      icon={FileQuestion}
      title={title}
      description="The page you're looking for doesn't exist or has been moved."
      {...props}
    />
  )
);
EmptyStateNotFound.displayName = 'EmptyStateNotFound';

export {
  EmptyState,
  EmptyStateNoData,
  EmptyStateNoResults,
  EmptyStateNotFound,
};

