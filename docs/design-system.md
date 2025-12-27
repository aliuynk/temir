# Temir Design System

**Status:** Active  
**Owner:** Web  
**Last Updated:** November 2025

This document describes the production-grade design system built for Temir.

---

## Overview

The `@temir/ui` package provides a comprehensive component library built on:

- **Radix UI** primitives for accessibility and composability
- **Tailwind CSS** for styling with design tokens
- **Class Variance Authority (CVA)** for variant management
- **Framer Motion** for animations

## Installation

The design system is available as a workspace package:

```bash
pnpm add @temir/ui
```

## Architecture

```
packages/ui/
├── src/
│   ├── components/
│   │   ├── ui/              # Core components
│   │   │   ├── accordion.tsx
│   │   │   ├── alert.tsx
│   │   │   ├── avatar.tsx
│   │   │   ├── badge.tsx
│   │   │   ├── breadcrumb.tsx
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── checkbox.tsx
│   │   │   ├── collapsible.tsx
│   │   │   ├── command.tsx
│   │   │   ├── data-table.tsx
│   │   │   ├── dialog.tsx
│   │   │   ├── dropdown-menu.tsx
│   │   │   ├── empty-state.tsx
│   │   │   ├── form.tsx
│   │   │   ├── input.tsx
│   │   │   ├── label.tsx
│   │   │   ├── page.tsx
│   │   │   ├── popover.tsx
│   │   │   ├── progress.tsx
│   │   │   ├── radio-group.tsx
│   │   │   ├── scroll-area.tsx
│   │   │   ├── select.tsx
│   │   │   ├── separator.tsx
│   │   │   ├── sheet.tsx
│   │   │   ├── sidebar.tsx
│   │   │   ├── skeleton.tsx
│   │   │   ├── sonner.tsx
│   │   │   ├── spinner.tsx
│   │   │   ├── status-badge.tsx
│   │   │   ├── switch.tsx
│   │   │   ├── table.tsx
│   │   │   ├── tabs.tsx
│   │   │   ├── textarea.tsx
│   │   │   └── tooltip.tsx
│   │   ├── mode-toggle.tsx
│   │   ├── theme-provider.tsx
│   │   └── theme-switcher.tsx
│   ├── globals.css          # Design tokens & base styles
│   ├── index.tsx            # Public exports
│   └── utils.ts             # Utility functions
├── tailwind.config.ts       # Shared Tailwind configuration
└── package.json
```

---

## Design Tokens

### Colors

The design system uses HSL-based CSS custom properties for easy theming:

```css
/* Primary Brand Color (Deep Violet) */
--primary: 262 83% 58%;
--primary-foreground: 210 40% 98%;

/* Semantic Colors */
--success: 142 76% 36%;
--warning: 38 92% 50%;
--destructive: 0 84% 60%;
--info: 199 89% 48%;

/* Neutral Colors */
--background: 0 0% 100%;
--foreground: 224 71% 4%;
--muted: 220 14% 96%;
--muted-foreground: 220 9% 46%;
```

### Spacing

Standard spacing scale using Tailwind defaults plus custom values:

```css
--space-0: 0;
--space-1: 0.25rem;
--space-2: 0.5rem;
--space-3: 0.75rem;
--space-4: 1rem;
--space-6: 1.5rem;
--space-8: 2rem;
--space-12: 3rem;
--space-16: 4rem;
```

### Border Radius

```css
--radius: 0.5rem;
--radius-sm: 0.25rem;
--radius-lg: 0.75rem;
--radius-xl: 1rem;
--radius-2xl: 1.5rem;
--radius-full: 9999px;
```

### Z-Index Scale

```css
--z-dropdown: 50;
--z-sticky: 100;
--z-fixed: 200;
--z-modal-backdrop: 300;
--z-modal: 400;
--z-popover: 500;
--z-tooltip: 600;
--z-toast: 700;
--z-command: 800;
```

---

## Component Categories

### Primitives (Radix-based)

Low-level, accessible components:

| Component      | Description                  |
| -------------- | ---------------------------- |
| `Dialog`       | Modal dialogs with overlay   |
| `DropdownMenu` | Dropdown menus with submenus |
| `Popover`      | Floating content panels      |
| `Tooltip`      | Hover tooltips               |
| `Select`       | Select dropdowns             |
| `Checkbox`     | Checkbox inputs              |
| `Switch`       | Toggle switches              |
| `RadioGroup`   | Radio button groups          |
| `Accordion`    | Collapsible sections         |
| `Collapsible`  | Simple collapse/expand       |
| `ScrollArea`   | Custom scrollbars            |
| `Sheet`        | Side panels/drawers          |

### Form Components

| Component         | Description                                                                   |
| ----------------- | ----------------------------------------------------------------------------- |
| `Button`          | Buttons with variants (default, secondary, outline, ghost, link, destructive) |
| `Input`           | Text inputs                                                                   |
| `Textarea`        | Multi-line text inputs                                                        |
| `Label`           | Form labels                                                                   |
| `Form`            | Form wrapper with react-hook-form integration                                 |
| `FormField`       | Individual form field with validation                                         |
| `FormItem`        | Form item container                                                           |
| `FormLabel`       | Form field label                                                              |
| `FormControl`     | Form control wrapper                                                          |
| `FormDescription` | Field description text                                                        |
| `FormMessage`     | Validation error message                                                      |

### Data Display

| Component     | Description                                                  |
| ------------- | ------------------------------------------------------------ |
| `Badge`       | Status badges                                                |
| `Card`        | Content cards                                                |
| `Table`       | Data tables                                                  |
| `Tabs`        | Tab navigation                                               |
| `DataTable`   | Full-featured data table with sorting, filtering, pagination |
| `Avatar`      | User avatars with fallback                                   |
| `Progress`    | Progress bars                                                |
| `StatusBadge` | Run status indicators                                        |

### Feedback

| Component    | Description                                    |
| ------------ | ---------------------------------------------- |
| `Alert`      | Alert messages (success, warning, error, info) |
| `Skeleton`   | Loading skeletons                              |
| `Spinner`    | Loading spinners                               |
| `Toaster`    | Toast notifications (via Sonner)               |
| `EmptyState` | Empty state placeholders                       |

### Navigation

| Component    | Description                       |
| ------------ | --------------------------------- |
| `Breadcrumb` | Breadcrumb navigation             |
| `Sidebar`    | Collapsible sidebar with sections |
| `Command`    | Command palette (⌘K)              |

### Layout

| Component     | Description                                  |
| ------------- | -------------------------------------------- |
| `Page`        | Page wrapper                                 |
| `PageHeader`  | Page header with title, description, actions |
| `PageContent` | Page content area                            |
| `PageSection` | Grouped content sections                     |
| `PageShell`   | Container with consistent padding            |

---

## Usage Examples

### Basic Button

```tsx
import { Button } from '@temir/ui';

<Button variant="default" size="lg">
  Click me
</Button>;
```

### Form with Validation

```tsx
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  Input,
  Button,
} from '@temir/ui';
import { useForm } from 'react-hook-form';

function MyForm() {
  const form = useForm();

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input placeholder="email@example.com" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit">Submit</Button>
      </form>
    </Form>
  );
}
```

### Data Table

```tsx
import { DataTable, DataTableColumnHeader, type ColumnDef } from '@temir/ui';

const columns: ColumnDef<User>[] = [
  {
    accessorKey: 'name',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
  },
  {
    accessorKey: 'email',
    header: 'Email',
  },
];

<DataTable
  columns={columns}
  data={users}
  searchKey="name"
  searchPlaceholder="Search users..."
  showPagination
/>;
```

### Toast Notifications

```tsx
import { toast } from '@temir/ui';

// Success toast
toast.success('Changes saved successfully');

// Error toast
toast.error('Failed to save changes');

// With action
toast('New message', {
  action: {
    label: 'View',
    onClick: () => navigate('/messages'),
  },
});
```

### Run Status Badge

```tsx
import { RunStatusBadge } from '@temir/ui';

<RunStatusBadge status="running" />
<RunStatusBadge status="succeeded" />
<RunStatusBadge status="failed" />
```

---

## Theming

### Dark Mode

The design system supports dark mode via the `ThemeProvider`:

```tsx
import { ThemeProvider } from '@temir/ui';

<ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
  {children}
</ThemeProvider>;
```

### Custom Themes

Override CSS custom properties to create custom themes:

```css
:root {
  --primary: 262 83% 58%;
  --primary-foreground: 210 40% 98%;
}

.dark {
  --primary: 263 70% 50%;
  --primary-foreground: 210 40% 98%;
}
```

---

## Tailwind Configuration

Extend the shared Tailwind config in your app:

```ts
// apps/web/tailwind.config.ts
import sharedConfig from '@temir/ui/tailwind.config';

const config = {
  ...sharedConfig,
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
};

export default config;
```

---

## Storybook

The design system includes Storybook for component development:

```bash
pnpm --filter @temir/ui storybook
```

Access at `http://localhost:6006`.

---

## Best Practices

### 1. Use Design Tokens

Always use CSS custom properties for colors, spacing, and other values:

```tsx
// ✅ Good
<div className="bg-primary text-primary-foreground" />

// ❌ Bad
<div className="bg-violet-600 text-white" />
```

### 2. Compose Components

Build complex UIs by composing smaller components:

```tsx
<Card>
  <CardHeader>
    <CardTitle>Title</CardTitle>
    <CardDescription>Description</CardDescription>
  </CardHeader>
  <CardContent>Content here</CardContent>
</Card>
```

### 3. Use Variants

Leverage CVA variants for consistent styling:

```tsx
<Button variant="destructive" size="sm" />
<Badge variant="success" />
<Alert variant="warning" />
```

### 4. Accessibility First

All components are built with accessibility in mind:

- Proper ARIA attributes
- Keyboard navigation
- Focus management
- Screen reader support

---

## App Integration

### Web Application (`apps/web`)

The design system is integrated into the web application through:

#### 1. Global Styles

```css
/* apps/web/src/app/globals.css */
@import '@temir/ui/globals.css';

/* App-specific overrides if needed */
```

#### 2. Tailwind Configuration

```typescript
// apps/web/tailwind.config.ts
import sharedConfig from '@temir/ui/tailwind.config';

const config = {
  ...sharedConfig,
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
};

export default config;
```

#### 3. Provider Setup

```tsx
// apps/web/src/components/providers.tsx
import { ThemeProvider, Toaster } from '@temir/ui';

export function Providers({ children }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      {children}
      <Toaster />
    </ThemeProvider>
  );
}
```

#### 4. Component Usage

```tsx
// Any page or component
import { Button, Card, CardHeader, CardTitle, CardContent, DataTable, toast } from '@temir/ui';

function MyPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>My Card</CardTitle>
      </CardHeader>
      <CardContent>
        <Button onClick={() => toast.success('Clicked!')}>Click me</Button>
      </CardContent>
    </Card>
  );
}
```

### Console Layout Integration

The Console uses design system components for its shell:

```tsx
// apps/web/src/components/console/console-layout.tsx
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarNav,
  SidebarFooter,
  Breadcrumb,
  PageShell,
  CommandMenu,
  Toaster,
} from '@temir/ui';
```

---

## Related Documentation

| Document                                               | Content                                     |
| ------------------------------------------------------ | ------------------------------------------- |
| [web-architecture.md](./web-architecture.md)           | State management, providers, error handling |
| [implementation-status.md](./implementation-status.md) | Build status and component inventory        |
| [local-development.md](./local-development.md)         | Running Storybook locally                   |

---

## Migration Guide

### From shadcn/ui

The design system is compatible with shadcn/ui patterns. Key differences:

1. Import from `@temir/ui` instead of `@/components/ui`
2. Use `StatusBadge` for run statuses
3. Use `DataTable` for data tables with built-in features
4. Use `Sidebar` for console navigation

---

## Contributing

1. Add new components to `packages/ui/src/components/ui/`
2. Export from `packages/ui/src/index.tsx`
3. Add Storybook stories
4. Update this documentation

---

## Changelog

| Date     | Change                                   |
| -------- | ---------------------------------------- |
| Nov 2025 | Initial design system with 36 components |
| Nov 2025 | Added Zustand store integration docs     |
| Nov 2025 | Added console layout integration         |
