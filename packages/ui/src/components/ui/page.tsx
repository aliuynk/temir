import * as React from 'react';

import { cn } from '../../utils';

// Page container
const Page = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex flex-col min-h-screen', className)}
    {...props}
  />
));
Page.displayName = 'Page';

// Page header with title, description, and actions
interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}

const PageHeader = React.forwardRef<HTMLDivElement, PageHeaderProps>(
  ({ title, description, actions, className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex flex-col gap-4 pb-6', className)}
      {...props}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
);
PageHeader.displayName = 'PageHeader';

// Page content area
const PageContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex-1', className)}
    {...props}
  />
));
PageContent.displayName = 'PageContent';

// Page section for grouping content
interface PageSectionProps extends React.HTMLAttributes<HTMLElement> {
  title?: string;
  description?: string;
}

const PageSection = React.forwardRef<HTMLElement, PageSectionProps>(
  ({ title, description, className, children, ...props }, ref) => (
    <section
      ref={ref}
      className={cn('space-y-4', className)}
      {...props}
    >
      {(title || description) && (
        <div className="space-y-1">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      )}
      {children}
    </section>
  )
);
PageSection.displayName = 'PageSection';

// Page footer
const PageFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('mt-auto pt-6', className)}
    {...props}
  />
));
PageFooter.displayName = 'PageFooter';

// Page shell - wraps content with consistent padding
const PageShell = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('container py-6 lg:py-8', className)}
    {...props}
  />
));
PageShell.displayName = 'PageShell';

// Page loading state
const PageLoading = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { message?: string }
>(({ message = 'Loading...', className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'flex flex-col items-center justify-center min-h-[400px] gap-4',
      className
    )}
    {...props}
  >
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    <p className="text-sm text-muted-foreground">{message}</p>
  </div>
));
PageLoading.displayName = 'PageLoading';

// Page error state
interface PageErrorProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  message?: string;
  retry?: () => void;
}

const PageError = React.forwardRef<HTMLDivElement, PageErrorProps>(
  (
    {
      title = 'Something went wrong',
      message = 'An error occurred while loading this page.',
      retry,
      className,
      ...props
    },
    ref
  ) => (
    <div
      ref={ref}
      className={cn(
        'flex flex-col items-center justify-center min-h-[400px] gap-4 text-center',
        className
      )}
      {...props}
    >
      <div className="rounded-full bg-destructive/10 p-4">
        <svg
          className="h-8 w-8 text-destructive"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
      </div>
      <div className="space-y-1">
        <h3 className="font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground max-w-sm">{message}</p>
      </div>
      {retry && (
        <button
          onClick={retry}
          className="text-sm text-primary hover:underline"
        >
          Try again
        </button>
      )}
    </div>
  )
);
PageError.displayName = 'PageError';

export {
  Page,
  PageContent,
  PageError,
  PageFooter,
  PageHeader,
  PageLoading,
  PageSection,
  PageShell,
};

