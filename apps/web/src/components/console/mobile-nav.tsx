'use client';

import {
    cn, Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger
} from '@ac/ui';
import {
    CreditCard,
    FileText,
    Hammer,
    LayoutDashboard,
    MoreHorizontal,
    Package,
    Play,
    Settings,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';

// ============================================================================
// Mobile Bottom Navigation
// ============================================================================

interface NavItem {
    href: string;
    icon: React.ElementType;
    label: string;
}

const primaryNavItems: NavItem[] = [
    { href: '/console', icon: LayoutDashboard, label: 'Home' },
    { href: '/console/helpers', icon: Package, label: 'Helpers' },
    { href: '/console/runs', icon: Play, label: 'Runs' },
    { href: '/console/receipts', icon: FileText, label: 'Receipts' },
];

const moreNavItems: NavItem[] = [
    { href: '/console/builder', icon: Hammer, label: 'Builder' },
    { href: '/console/settings/billing', icon: CreditCard, label: 'Billing' },
    { href: '/console/settings', icon: Settings, label: 'Settings' },
];

interface MobileNavItemProps {
    item: NavItem;
    isActive: boolean;
}

function MobileNavItem({ item, isActive }: MobileNavItemProps) {
    return (
        <Link
            href={item.href}
            className={cn(
                'flex flex-col items-center justify-center gap-1 py-2 px-3 min-w-[64px]',
                'text-muted-foreground transition-colors duration-150',
                'active:scale-95',
                isActive && 'text-primary'
            )}
        >
            <item.icon className={cn(
                'h-5 w-5 transition-transform',
                isActive && 'scale-110'
            )} />
            <span className="text-[10px] font-medium">{item.label}</span>
        </Link>
    );
}

export function MobileBottomNav() {
    const pathname = usePathname();
    const [moreOpen, setMoreOpen] = React.useState(false);

    const isActive = (href: string) => {
        if (href === '/console') {
            return pathname === '/console';
        }
        return pathname.startsWith(href);
    };

    return (
        <nav className={cn(
            'fixed bottom-0 left-0 right-0 z-50',
            'border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80',
            'pb-safe', // Safe area for iOS devices
            'md:hidden' // Hide on desktop
        )}>
            <div className="flex items-center justify-around">
                {primaryNavItems.map((item) => (
                    <MobileNavItem
                        key={item.href}
                        item={item}
                        isActive={isActive(item.href)}
                    />
                ))}

                {/* More Menu */}
                <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                    <SheetTrigger asChild>
                        <button
                            className={cn(
                                'flex flex-col items-center justify-center gap-1 py-2 px-3 min-w-[64px]',
                                'text-muted-foreground transition-colors duration-150',
                                'active:scale-95'
                            )}
                        >
                            <MoreHorizontal className="h-5 w-5" />
                            <span className="text-[10px] font-medium">More</span>
                        </button>
                    </SheetTrigger>
                    <SheetContent side="bottom" className="pb-safe">
                        <SheetHeader>
                            <SheetTitle className="text-left">More Options</SheetTitle>
                        </SheetHeader>
                        <div className="grid grid-cols-3 gap-4 py-6">
                            {moreNavItems.map((item) => (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    onClick={() => setMoreOpen(false)}
                                    className={cn(
                                        'flex flex-col items-center justify-center gap-2 p-4 rounded-lg',
                                        'text-muted-foreground transition-colors',
                                        'hover:bg-muted active:scale-95',
                                        isActive(item.href) && 'text-primary bg-primary/10'
                                    )}
                                >
                                    <item.icon className="h-6 w-6" />
                                    <span className="text-xs font-medium">{item.label}</span>
                                </Link>
                            ))}
                        </div>
                    </SheetContent>
                </Sheet>
            </div>
        </nav>
    );
}

// ============================================================================
// Mobile Header
// ============================================================================

interface MobileHeaderProps {
    title?: string;
    showBackButton?: boolean;
    actions?: React.ReactNode;
}

export function MobileHeader({ title, actions }: MobileHeaderProps) {
    return (
        <header className={cn(
            'sticky top-0 z-40 w-full',
            'border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80',
            'px-4 py-3',
            'md:hidden' // Hide on desktop
        )}>
            <div className="flex items-center justify-between">
                <h1 className="text-lg font-semibold truncate">{title}</h1>
                {actions && (
                    <div className="flex items-center gap-2">
                        {actions}
                    </div>
                )}
            </div>
        </header>
    );
}
