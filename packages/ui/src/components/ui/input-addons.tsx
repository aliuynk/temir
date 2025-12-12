'use client';

import * as React from 'react';
import { cn } from '../../utils';
import { Input, type InputProps } from './input';

// ============================================================================
// Input with Icon/Addon
// ============================================================================

interface InputWithAddonProps extends Omit<InputProps, 'className'> {
    /** Icon or element to display at the start */
    leadingIcon?: React.ReactNode;
    /** Icon or element to display at the end */
    trailingIcon?: React.ReactNode;
    /** Text addon at the start (e.g., "$", "https://") */
    leadingAddon?: string;
    /** Text addon at the end (e.g., ".com", "%") */
    trailingAddon?: string;
    /** Additional class for the wrapper */
    wrapperClassName?: string;
    /** Additional class for the input */
    inputClassName?: string;
    /** Show error state */
    error?: boolean;
    /** Show success state */
    success?: boolean;
}

const InputWithAddon = React.forwardRef<HTMLInputElement, InputWithAddonProps>(
    ({
        leadingIcon,
        trailingIcon,
        leadingAddon,
        trailingAddon,
        wrapperClassName,
        inputClassName,
        error,
        success,
        disabled,
        ...props
    }, ref) => {
        return (
            <div
                className={cn(
                    'flex items-center w-full rounded-md border border-input bg-background text-sm',
                    'ring-offset-background',
                    'focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
                    error && 'border-destructive focus-within:ring-destructive',
                    success && 'border-emerald-500 focus-within:ring-emerald-500',
                    disabled && 'opacity-50 cursor-not-allowed',
                    wrapperClassName
                )}
            >
                {/* Leading Addon */}
                {leadingAddon && (
                    <span className="flex items-center px-3 text-muted-foreground border-r bg-muted/50 rounded-l-md h-10">
                        {leadingAddon}
                    </span>
                )}

                {/* Leading Icon */}
                {leadingIcon && (
                    <span className="flex items-center pl-3 text-muted-foreground">
                        {leadingIcon}
                    </span>
                )}

                {/* Input */}
                <Input
                    ref={ref}
                    disabled={disabled}
                    className={cn(
                        'border-0 focus-visible:ring-0 focus-visible:ring-offset-0',
                        leadingIcon && 'pl-2',
                        trailingIcon && 'pr-2',
                        leadingAddon && 'rounded-l-none',
                        trailingAddon && 'rounded-r-none',
                        inputClassName
                    )}
                    {...props}
                />

                {/* Trailing Icon */}
                {trailingIcon && (
                    <span className="flex items-center pr-3 text-muted-foreground">
                        {trailingIcon}
                    </span>
                )}

                {/* Trailing Addon */}
                {trailingAddon && (
                    <span className="flex items-center px-3 text-muted-foreground border-l bg-muted/50 rounded-r-md h-10">
                        {trailingAddon}
                    </span>
                )}
            </div>
        );
    }
);
InputWithAddon.displayName = 'InputWithAddon';

// ============================================================================
// Currency Input
// ============================================================================

interface CurrencyInputProps extends Omit<InputProps, 'onChange' | 'value' | 'type'> {
    /** Currency code (e.g., "USD", "EUR") */
    currency?: string;
    /** Value in minor units (cents) */
    value?: number;
    /** Callback when value changes (in minor units) */
    onValueChange?: (value: number) => void;
    /** Show currency symbol instead of code */
    showSymbol?: boolean;
}

const currencySymbols: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    JPY: '¥',
    CAD: 'CA$',
    AUD: 'A$',
};

const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
    ({
        currency = 'USD',
        value,
        onValueChange,
        showSymbol = true,
        disabled,
        ...props
    }, ref) => {
        // Convert minor units to display value
        const displayValue = value !== undefined ? (value / 100).toFixed(2) : '';

        const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
            const inputValue = e.target.value.replace(/[^0-9.]/g, '');
            const numValue = parseFloat(inputValue) || 0;
            const minorValue = Math.round(numValue * 100);
            onValueChange?.(minorValue);
        };

        const prefix = showSymbol
            ? (currencySymbols[currency] || currency)
            : currency;

        return (
            <InputWithAddon
                ref={ref}
                type="text"
                inputMode="decimal"
                leadingAddon={prefix}
                value={displayValue}
                onChange={handleChange}
                disabled={disabled}
                placeholder="0.00"
                {...props}
            />
        );
    }
);
CurrencyInput.displayName = 'CurrencyInput';

// ============================================================================
// Character Count Input
// ============================================================================

interface CharacterCountInputProps extends InputProps {
    /** Maximum characters allowed */
    maxLength: number;
    /** Show count only when approaching limit */
    showOnFocus?: boolean;
}

const CharacterCountInput = React.forwardRef<HTMLInputElement, CharacterCountInputProps>(
    ({ maxLength, showOnFocus = false, value, ...props }, ref) => {
        const [isFocused, setIsFocused] = React.useState(false);
        const currentLength = String(value || '').length;
        const remaining = maxLength - currentLength;
        const isNearLimit = remaining <= Math.max(10, maxLength * 0.1);

        const showCount = !showOnFocus || isFocused || isNearLimit;

        return (
            <div className="relative">
                <Input
                    ref={ref}
                    value={value}
                    maxLength={maxLength}
                    onFocus={(e) => {
                        setIsFocused(true);
                        props.onFocus?.(e);
                    }}
                    onBlur={(e) => {
                        setIsFocused(false);
                        props.onBlur?.(e);
                    }}
                    {...props}
                />
                {showCount && (
                    <span
                        className={cn(
                            'absolute right-3 top-1/2 -translate-y-1/2 text-xs tabular-nums transition-colors',
                            remaining <= 0 && 'text-destructive font-medium',
                            remaining > 0 && remaining <= 10 && 'text-amber-500',
                            remaining > 10 && 'text-muted-foreground'
                        )}
                    >
                        {remaining}
                    </span>
                )}
            </div>
        );
    }
);
CharacterCountInput.displayName = 'CharacterCountInput';

export { CharacterCountInput, CurrencyInput, InputWithAddon };
export type { CharacterCountInputProps, CurrencyInputProps, InputWithAddonProps };

