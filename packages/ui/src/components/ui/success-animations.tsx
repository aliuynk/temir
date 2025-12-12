'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, PartyPopper } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../utils';

// ============================================================================
// Success Checkmark Animation
// ============================================================================

interface SuccessCheckmarkProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Size of the checkmark */
    size?: 'sm' | 'md' | 'lg' | 'xl';
    /** Whether the animation is visible */
    visible?: boolean;
    /** Optional success message */
    message?: string;
    /** Animation delay in ms */
    delay?: number;
}

const sizeMap = {
    sm: { container: 'w-12 h-12', icon: 'h-6 w-6', text: 'text-sm' },
    md: { container: 'w-16 h-16', icon: 'h-8 w-8', text: 'text-base' },
    lg: { container: 'w-20 h-20', icon: 'h-10 w-10', text: 'text-lg' },
    xl: { container: 'w-24 h-24', icon: 'h-12 w-12', text: 'text-xl' },
};

function SuccessCheckmark({
    size = 'md',
    visible = true,
    message,
    delay = 0,
    className,
    ...props
}: SuccessCheckmarkProps) {
    const sizes = sizeMap[size];

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.5 }}
                    transition={{
                        duration: 0.4,
                        delay: delay / 1000,
                        type: 'spring',
                        stiffness: 200,
                        damping: 15,
                    }}
                    className={cn(
                        'flex flex-col items-center justify-center gap-3',
                        className
                    )}
                >
                    {/* Animated Circle */}
                    <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{
                            delay: delay / 1000,
                            type: 'spring',
                            stiffness: 260,
                            damping: 20,
                        }}
                        className={cn(
                            'flex items-center justify-center rounded-full',
                            'bg-emerald-100 dark:bg-emerald-900/30',
                            sizes.container
                        )}
                    >
                        {/* Checkmark */}
                        <motion.div
                            initial={{ scale: 0, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: (delay + 200) / 1000, duration: 0.3 }}
                        >
                            <CheckCircle2
                                className={cn('text-emerald-600 dark:text-emerald-400', sizes.icon)}
                            />
                        </motion.div>
                    </motion.div>

                    {/* Message */}
                    {message && (
                        <motion.p
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: (delay + 400) / 1000 }}
                            className={cn('font-medium text-foreground', sizes.text)}
                        >
                            {message}
                        </motion.p>
                    )}
                </motion.div>
            )}
        </AnimatePresence>
    );
}

// ============================================================================
// Confetti Celebration
// ============================================================================

interface ConfettiProps {
    /** Number of confetti pieces */
    count?: number;
    /** Whether confetti is active */
    active?: boolean;
    /** Duration before auto-cleanup (ms) */
    duration?: number;
}

function Confetti({ count = 50, active = true, duration = 3000 }: ConfettiProps) {
    const [particles, setParticles] = React.useState<Array<{
        id: number;
        x: number;
        y: number;
        color: string;
        rotation: number;
        scale: number;
    }>>([]);

    React.useEffect(() => {
        if (!active) {
            setParticles([]);
            return;
        }

        const colors = [
            '#f43f5e', // rose
            '#8b5cf6', // violet
            '#3b82f6', // blue
            '#10b981', // emerald
            '#f59e0b', // amber
            '#ec4899', // pink
        ];

        const newParticles = Array.from({ length: count }, (_, i) => {
            const colorIndex = Math.floor(Math.random() * colors.length);
            return {
                id: i,
                x: Math.random() * 100,
                y: Math.random() * -50 - 10,
                color: colors[colorIndex] ?? '#f43f5e',
                rotation: Math.random() * 360,
                scale: 0.5 + Math.random() * 0.5,
            };
        });

        setParticles(newParticles);

        const timer = setTimeout(() => {
            setParticles([]);
        }, duration);

        return () => clearTimeout(timer);
    }, [active, count, duration]);

    if (!active || particles.length === 0) return null;

    return (
        <div className="fixed inset-0 pointer-events-none overflow-hidden z-50">
            {particles.map((particle) => (
                <motion.div
                    key={particle.id}
                    initial={{
                        x: `${particle.x}vw`,
                        y: `${particle.y}vh`,
                        rotate: 0,
                        scale: particle.scale,
                    }}
                    animate={{
                        y: '110vh',
                        rotate: particle.rotation + 720,
                    }}
                    transition={{
                        duration: 3 + Math.random() * 2,
                        ease: 'linear',
                    }}
                    className="absolute w-3 h-3 rounded-sm"
                    style={{ backgroundColor: particle.color }}
                />
            ))}
        </div>
    );
}

// ============================================================================
// Success Modal/Dialog Content
// ============================================================================

interface SuccessModalContentProps {
    /** Main title */
    title: string;
    /** Description text */
    description?: string;
    /** Show confetti */
    confetti?: boolean;
    /** Custom icon (defaults to checkmark) */
    icon?: React.ReactNode;
    /** Children for custom content */
    children?: React.ReactNode;
}

function SuccessModalContent({
    title,
    description,
    confetti = false,
    icon,
    children,
}: SuccessModalContentProps) {
    return (
        <div className="flex flex-col items-center text-center py-6">
            {confetti && <Confetti active duration={3000} />}

            <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                className="flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/30 mb-4"
            >
                {icon || (
                    <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
                )}
            </motion.div>

            <motion.h3
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="text-lg font-semibold"
            >
                {title}
            </motion.h3>

            {description && (
                <motion.p
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="mt-2 text-sm text-muted-foreground max-w-sm"
                >
                    {description}
                </motion.p>
            )}

            {children && (
                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 }}
                    className="mt-4 w-full"
                >
                    {children}
                </motion.div>
            )}
        </div>
    );
}

// ============================================================================
// Celebration Icon (Party Popper)
// ============================================================================

interface CelebrationIconProps extends React.HTMLAttributes<HTMLDivElement> {
    size?: 'sm' | 'md' | 'lg';
    animate?: boolean;
}

function CelebrationIcon({
    size = 'md',
    animate = true,
    className,
    ...props
}: CelebrationIconProps) {
    const sizes = sizeMap[size];

    return (
        <motion.div
            initial={animate ? { rotate: -15 } : undefined}
            animate={animate ? { rotate: [15, -15, 15] } : undefined}
            transition={{ repeat: Infinity, duration: 0.5 }}
            className={cn(
                'flex items-center justify-center rounded-full',
                'bg-amber-100 dark:bg-amber-900/30',
                sizes.container,
                className
            )}
        >
            <PartyPopper className={cn('text-amber-600 dark:text-amber-400', sizes.icon)} />
        </motion.div>
    );
}

export { CelebrationIcon, Confetti, SuccessCheckmark, SuccessModalContent };
export type { CelebrationIconProps, ConfettiProps, SuccessCheckmarkProps, SuccessModalContentProps };

