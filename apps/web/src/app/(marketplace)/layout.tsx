import { Button } from '@ac/ui';
import { SignedIn, SignedOut, SignInButton, SignUpButton, UserButton } from '@clerk/nextjs';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '../../components/theme-toggle';

export default function MarketplaceLayout({ children }: { children: ReactNode }) {
    return (
        <div className="flex min-h-screen flex-col">
            <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
                <div className="container flex h-14 items-center">
                    <div className="mr-4 flex">
                        <a className="mr-6 flex items-center space-x-2" href="/">
                            <span className="hidden font-bold sm:inline-block">Agent Commons</span>
                        </a>
                        <nav className="flex items-center space-x-6 text-sm font-medium">
                            <a className="transition-colors hover:text-foreground/80 text-foreground/60" href="/docs">Docs</a>
                            <a className="transition-colors hover:text-foreground/80 text-foreground/60" href="/blog">Blog</a>
                        </nav>
                    </div>
                    <div className="flex flex-1 items-center justify-between space-x-2 md:justify-end">
                        <div className="w-full flex-1 md:w-auto md:flex-none">
                            {/* Search placeholder */}
                        </div>
                        <nav className="flex items-center gap-4">
                            <ThemeToggle />
                            <SignedIn>
                                <Button variant="ghost" asChild>
                                    <Link href="/console">Console</Link>
                                </Button>
                                <UserButton />
                            </SignedIn>
                            <SignedOut>
                                <Button variant="ghost" asChild>
                                    <SignInButton />
                                </Button>
                                <Button asChild>
                                    <SignUpButton />
                                </Button>
                            </SignedOut>
                        </nav>
                    </div>
                </div>
            </header>
            <main className="flex-1">{children}</main>
            <footer className="py-6 md:px-8 md:py-0">
                <div className="container flex flex-col items-center justify-between gap-4 md:h-24 md:flex-row">
                    <p className="text-center text-sm leading-loose text-muted-foreground md:text-left">
                        Built by Agent Commons.
                    </p>
                </div>
            </footer>
        </div>
    );
}
