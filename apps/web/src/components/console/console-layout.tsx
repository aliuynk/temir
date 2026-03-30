'use client';

import { useAuth, useUser } from '@clerk/nextjs';
import {
  Breadcrumb,
  BreadcrumbItem as BreadcrumbItemComponent,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ModeToggle,
  Separator,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  UserAvatar,
} from '@temir/ui';
import {
  ChevronsUpDown,
  CreditCard,
  DollarSign,
  FileText,
  Hammer,
  HelpCircle,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Package,
  Play,
  Plug,
  Plus,
  Search,
  Server,
  Settings,
  Store,
  Slack,
  Sparkles,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, type ElementType, type ReactNode, useEffect } from 'react';

import { BalanceWidget } from '@/features/billing';
import { TenantSwitcher } from '@/features/onboarding';
import { useTenantInit } from '@/features/onboarding/hooks/use-tenant-init';
import { normalizeConsolePathname } from '@/lib/console-path';
import { useUIStore } from '@/stores/ui-store';

import { MobileBottomNav } from './mobile-nav';

interface ConsoleLayoutProps {
  children: ReactNode;
  billingEnabled?: boolean;
}

interface ConsoleNavItem {
  title: string;
  url: string;
  icon: ElementType;
  requiresBilling?: boolean;
}

// Navigation items
const mainNavItems: ConsoleNavItem[] = [
  {
    title: 'Dashboard',
    url: '/console',
    icon: LayoutDashboard,
  },
  {
    title: 'Helpers',
    url: '/console/helpers',
    icon: Package,
  },
  {
    title: 'Marketplace',
    url: '/console/marketplace',
    icon: Store,
  },
  {
    title: 'Runs',
    url: '/console/runs',
    icon: Play,
  },
  {
    title: 'Receipts',
    url: '/console/receipts',
    icon: FileText,
  },
];

const integrationItems: ConsoleNavItem[] = [
  {
    title: 'Slack',
    url: '/console/integrations/slack',
    icon: Slack,
  },
];

const builderItems: ConsoleNavItem[] = [
  {
    title: 'My Helpers',
    url: '/console/builder',
    icon: Hammer,
  },
  {
    title: 'Hosting Credits',
    url: '/console/builder/hosting',
    icon: Server,
    requiresBilling: true,
  },
];

const settingsItems: ConsoleNavItem[] = [
  {
    title: 'Team',
    url: '/console/settings/team',
    icon: Users,
  },
  {
    title: 'Billing',
    url: '/console/settings/billing',
    icon: CreditCard,
    requiresBilling: true,
  },
  {
    title: 'Earnings',
    url: '/console/settings/earnings',
    icon: DollarSign,
  },
  {
    title: 'Installs',
    url: '/console/settings/installs',
    icon: Plug,
  },
  {
    title: 'Settings',
    url: '/console/settings',
    icon: Settings,
  },
];

// Command palette items
const commandItems = [
  {
    heading: 'Quick Actions',
    items: [
      { icon: Play, label: 'Run a helper', action: '/console/helpers' },
      { icon: Plus, label: 'Create new helper', action: '/console/builder/new' },
      { icon: History, label: 'View recent runs', action: '/console/runs' },
    ],
  },
  {
    heading: 'Navigation',
    items: [
      { icon: Home, label: 'Go to Dashboard', action: '/console' },
      { icon: Package, label: 'Go to Helpers', action: '/console/helpers' },
      { icon: Store, label: 'Go to Marketplace', action: '/console/marketplace' },
      { icon: Settings, label: 'Go to Settings', action: '/console/settings' },
    ],
  },
];

export function ConsoleLayout({ children, billingEnabled = true }: ConsoleLayoutProps) {
  const pathname = usePathname();
  const normalizedPathname = normalizeConsolePathname(pathname);
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useAuth();
  const { commandOpen, setCommandOpen } = useUIStore();

  // Initialize tenant context
  const { loading: tenantLoading, hasTenant } = useTenantInit({ requireTenant: true });

  // Keyboard shortcut for command palette
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [commandOpen, setCommandOpen]);

  // Generate breadcrumbs from pathname
  const breadcrumbs = generateBreadcrumbs(normalizedPathname);
  const visibleBuilderItems = builderItems.filter(
    (item) => billingEnabled || !item.requiresBilling,
  );
  const visibleSettingsItems = settingsItems.filter(
    (item) => billingEnabled || !item.requiresBilling,
  );

  // Show loading state while initializing tenant
  if (tenantLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">Loading workspace...</p>
        </div>
      </div>
    );
  }

  // If no tenant after loading, the hook will redirect to onboarding
  if (!hasTenant) {
    return null;
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <Link href="/console">
                  <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Sparkles className="size-4" />
                  </div>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">Temir</span>
                    <span className="truncate text-xs text-muted-foreground">Console</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          {/* Tenant Switcher */}
          <div className="px-2 py-2">
            <TenantSwitcher />
          </div>
        </SidebarHeader>

        <SidebarContent>
          {/* Main Navigation */}
          <SidebarGroup>
            <SidebarGroupLabel>Platform</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {mainNavItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(normalizedPathname, item.url)}
                      tooltip={item.title}
                    >
                      <Link href={item.url}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {/* Builder */}
          <SidebarGroup>
            <SidebarGroupLabel>Builder</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {visibleBuilderItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(normalizedPathname, item.url)}
                      tooltip={item.title}
                    >
                      <Link href={item.url}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {/* Integrations */}
          <SidebarGroup>
            <SidebarGroupLabel>Integrations</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {integrationItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(normalizedPathname, item.url)}
                      tooltip={item.title}
                    >
                      <Link href={item.url}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {/* Settings */}
          <SidebarGroup className="mt-auto">
            <SidebarGroupLabel>Settings</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {visibleSettingsItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(normalizedPathname, item.url)}
                      tooltip={item.title}
                    >
                      <Link href={item.url}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        {/* Balance Widget - Shows before user menu */}
        {billingEnabled ? (
          <div className="border-t">
            <BalanceWidget variant="sidebar" />
          </div>
        ) : null}

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  >
                    <UserAvatar
                      src={user?.imageUrl}
                      name={user?.fullName || user?.username || 'User'}
                      size="sm"
                    />
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-semibold">
                        {user?.fullName || user?.username}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {user?.primaryEmailAddress?.emailAddress}
                      </span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
                  side="bottom"
                  align="end"
                  sideOffset={4}
                >
                  <DropdownMenuLabel className="p-0 font-normal">
                    <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                      <UserAvatar
                        src={user?.imageUrl}
                        name={user?.fullName || user?.username || 'User'}
                        size="default"
                      />
                      <div className="grid flex-1 text-left text-sm leading-tight">
                        <span className="truncate font-semibold">
                          {user?.fullName || user?.username}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {user?.primaryEmailAddress?.emailAddress}
                        </span>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/console/settings">
                      <Settings className="mr-2 h-4 w-4" />
                      Settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/docs">
                      <HelpCircle className="mr-2 h-4 w-4" />
                      Help & Docs
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => signOut({ redirectUrl: '/' })}
                    className="text-destructive focus:text-destructive"
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <SidebarInset>
        {/* Header */}
        <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />

          {/* Breadcrumbs */}
          <Breadcrumb>
            <BreadcrumbList>
              {breadcrumbs.map((crumb, index) => (
                <Fragment key={crumb.href}>
                  <BreadcrumbItemComponent className={index === 0 ? 'hidden md:block' : ''}>
                    {index === breadcrumbs.length - 1 ? (
                      <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink href={crumb.href}>{crumb.label}</BreadcrumbLink>
                    )}
                  </BreadcrumbItemComponent>
                  {index < breadcrumbs.length - 1 && (
                    <BreadcrumbSeparator className={index === 0 ? 'hidden md:block' : ''} />
                  )}
                </Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>

          {/* Search / Command Palette Trigger */}
          <div className="ml-auto flex items-center gap-2">
            <ModeToggle />
            <Button
              variant="outline"
              className="relative h-9 w-9 p-0 xl:h-10 xl:w-60 xl:justify-start xl:px-3 xl:py-2"
              onClick={() => setCommandOpen(true)}
            >
              <Search className="h-4 w-4 xl:mr-2" />
              <span className="hidden xl:inline-flex">Search...</span>
              <kbd className="pointer-events-none absolute right-1.5 top-2 hidden h-6 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 xl:flex">
                <span className="text-xs">⌘</span>K
              </kbd>
            </Button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-auto p-4 lg:p-6 pb-20 md:pb-6">{children}</main>
      </SidebarInset>

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav billingEnabled={billingEnabled} />

      {/* Command Palette */}
      <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {commandItems.map((group, i) => (
            <Fragment key={group.heading}>
              {i > 0 && <CommandSeparator />}
              <CommandGroup heading={group.heading}>
                {group.items.map((item) => (
                  <CommandItem
                    key={item.label}
                    onSelect={() => {
                      router.push(item.action);
                      setCommandOpen(false);
                    }}
                  >
                    <item.icon className="mr-2 h-4 w-4" />
                    {item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </Fragment>
          ))}
        </CommandList>
      </CommandDialog>
    </SidebarProvider>
  );
}

// Helper functions
function isActive(pathname: string, url: string): boolean {
  if (url === '/console') {
    return pathname === '/console';
  }
  return pathname.startsWith(url);
}

interface BreadcrumbItemData {
  label: string;
  href: string;
}

function generateBreadcrumbs(pathname: string): BreadcrumbItemData[] {
  const segments = pathname.split('/').filter(Boolean);
  const breadcrumbs: BreadcrumbItemData[] = [];

  let currentPath = '';

  for (const segment of segments) {
    currentPath += `/${segment}`;

    // Format the label
    let label = segment.charAt(0).toUpperCase() + segment.slice(1);

    // Handle special cases
    if (segment === 'console') {
      label = 'Console';
    }

    // Check if it's a dynamic segment (UUID or ID)
    if (
      segment.match(/^[a-f0-9-]{36}$/i) ||
      segment.startsWith('hlp_') ||
      segment.startsWith('run_')
    ) {
      label = 'Details';
    }

    breadcrumbs.push({
      label,
      href: currentPath,
    });
  }

  return breadcrumbs;
}
