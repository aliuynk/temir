'use client';

import { Button, cn } from '@ac/ui';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, FileText, LayoutDashboard, Play, Settings } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const navItems = [
    { href: '/console/helpers', label: 'Helpers', icon: LayoutDashboard },
    { href: '/console/runs', label: 'Runs', icon: Play },
    { href: '/console/receipts', label: 'Receipts', icon: FileText },
    { href: '/console/settings', label: 'Settings', icon: Settings },
];

export function ConsoleSidebar() {
    const pathname = usePathname();
    const [isCollapsed, setIsCollapsed] = useState(false);

    // Persist collapsed state
    useEffect(() => {
        const stored = localStorage.getItem('console-sidebar-collapsed');
        if (stored) setIsCollapsed(JSON.parse(stored));
    }, []);

    const toggleCollapse = () => {
        const newState = !isCollapsed;
        setIsCollapsed(newState);
        localStorage.setItem('console-sidebar-collapsed', JSON.stringify(newState));
    };

    return (
        <motion.aside
            initial={false}
            animate={{ width: isCollapsed ? 80 : 240 }}
            className="relative hidden h-screen border-r bg-card text-card-foreground md:flex flex-col"
        >
            <div className="flex h-14 items-center justify-between px-4 border-b">
                <AnimatePresence>
                    {!isCollapsed && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center gap-2 font-bold text-lg"
                        >
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                                AC
                            </div>
                            <span>Console</span>
                        </motion.div>
                    )}
                </AnimatePresence>
                {isCollapsed && (
                    <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
                        AC
                    </div>
                )}
            </div>

            <div className="flex-1 py-4 px-2 space-y-2">
                {navItems.map((item) => {
                    const isActive = pathname.startsWith(item.href);
                    return (
                        <Button
                            key={item.href}
                            variant={isActive ? 'secondary' : 'ghost'}
                            className={cn(
                                'w-full justify-start gap-2',
                                isCollapsed && 'justify-center px-2'
                            )}
                            asChild
                        >
                            <Link href={item.href}>
                                <item.icon className="h-5 w-5 shrink-0" />
                                {!isCollapsed && (
                                    <motion.span
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                    >
                                        {item.label}
                                    </motion.span>
                                )}
                            </Link>
                        </Button>
                    );
                })}
            </div>

            <div className="p-2 border-t">
                <Button
                    variant="ghost"
                    size="icon"
                    className="w-full"
                    onClick={toggleCollapse}
                >
                    {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                </Button>
            </div>
        </motion.aside>
    );
}
