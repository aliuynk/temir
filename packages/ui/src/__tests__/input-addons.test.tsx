import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CharacterCountInput, CurrencyInput, InputWithAddon } from '../components/ui/input-addons';

describe('InputWithAddon', () => {
    it('renders basic input', () => {
        render(<InputWithAddon placeholder="Enter text" />);
        expect(screen.getByPlaceholderText('Enter text')).toBeInTheDocument();
    });

    it('renders leading icon', () => {
        const TestIcon = () => <span data-testid="leading-icon">Icon</span>;
        render(<InputWithAddon leadingIcon={<TestIcon />} />);
        expect(screen.getByTestId('leading-icon')).toBeInTheDocument();
    });

    it('renders trailing icon', () => {
        const TestIcon = () => <span data-testid="trailing-icon">Icon</span>;
        render(<InputWithAddon trailingIcon={<TestIcon />} />);
        expect(screen.getByTestId('trailing-icon')).toBeInTheDocument();
    });

    it('renders leading addon text', () => {
        render(<InputWithAddon leadingAddon="https://" />);
        expect(screen.getByText('https://')).toBeInTheDocument();
    });

    it('renders trailing addon text', () => {
        render(<InputWithAddon trailingAddon=".com" />);
        expect(screen.getByText('.com')).toBeInTheDocument();
    });

    it('applies error styling when error prop is true', () => {
        const { container } = render(<InputWithAddon error />);
        expect(container.firstChild).toHaveClass('border-destructive');
    });

    it('applies success styling when success prop is true', () => {
        const { container } = render(<InputWithAddon success />);
        expect(container.firstChild).toHaveClass('border-emerald-500');
    });

    it('applies disabled styling when disabled', () => {
        const { container } = render(<InputWithAddon disabled />);
        expect(container.firstChild).toHaveClass('opacity-50');
    });
});

describe('CurrencyInput', () => {
    it('renders with USD symbol by default', () => {
        render(<CurrencyInput />);
        expect(screen.getByText('$')).toBeInTheDocument();
    });

    it('renders with EUR symbol', () => {
        render(<CurrencyInput currency="EUR" />);
        expect(screen.getByText('€')).toBeInTheDocument();
    });

    it('renders with GBP symbol', () => {
        render(<CurrencyInput currency="GBP" />);
        expect(screen.getByText('£')).toBeInTheDocument();
    });

    it('converts minor units to display value', () => {
        render(<CurrencyInput value={1234} />);
        expect(screen.getByDisplayValue('12.34')).toBeInTheDocument();
    });

    it('calls onValueChange with minor units on input', () => {
        const onValueChange = vi.fn();
        render(<CurrencyInput onValueChange={onValueChange} />);

        const input = screen.getByRole('textbox');
        fireEvent.change(input, { target: { value: '25.50' } });

        expect(onValueChange).toHaveBeenCalledWith(2550);
    });

    it('shows currency code when showSymbol is false', () => {
        render(<CurrencyInput currency="USD" showSymbol={false} />);
        expect(screen.getByText('USD')).toBeInTheDocument();
    });
});

describe('CharacterCountInput', () => {
    it('shows character count', () => {
        render(<CharacterCountInput maxLength={100} value="Hello" />);
        // 100 - 5 = 95 characters remaining
        expect(screen.getByText('95')).toBeInTheDocument();
    });

    it('shows warning color when near limit', () => {
        const { container } = render(
            <CharacterCountInput maxLength={50} value={'x'.repeat(45)} />
        );
        // 5 characters remaining - should show warning color
        expect(container.querySelector('.text-amber-500')).toBeInTheDocument();
    });

    it('shows error color when at limit', () => {
        const { container } = render(
            <CharacterCountInput maxLength={10} value={'x'.repeat(10)} />
        );
        // 0 characters remaining - should show destructive color
        expect(container.querySelector('.text-destructive')).toBeInTheDocument();
    });

    it('respects showOnFocus prop', () => {
        const { container } = render(
            <CharacterCountInput maxLength={100} showOnFocus value="" />
        );

        // Count should not be visible initially when value is not near limit
        const countElement = container.querySelector('.tabular-nums');
        // When showOnFocus is true and not focused, count is hidden unless near limit
        expect(countElement).not.toBeInTheDocument();
    });

    it('applies maxLength attribute to input', () => {
        render(<CharacterCountInput maxLength={50} />);
        const input = screen.getByRole('textbox');
        expect(input).toHaveAttribute('maxLength', '50');
    });
});
