# @temir/ui

This package contains the shared UI components for the Temir platform.
It is built on top of [Radix UI](https://www.radix-ui.com/) and [Tailwind CSS](https://tailwindcss.com/), following the [shadcn/ui](https://ui.shadcn.com/) pattern.

## Workflow

### Adding a New Component

1.  **Check shadcn/ui**: Look for the component in the [shadcn/ui documentation](https://ui.shadcn.com/docs/components).
2.  **Copy Code**: Copy the component code.
3.  **Paste**: Create a new file in `src/components/ui/[component-name].tsx`.
4.  **Export**: Export the component in `src/index.tsx`.
5.  **Update Imports**: Ensure imports (like `cn`) point to the local utils.

### Rules

- **"Dumb" Components Only**: Components here should be presentational and stateless (mostly).
- **No Business Logic**: Do not import domain types or logic from `apps/web`.
- **Accessibility**: Ensure all components are accessible (Radix UI handles most of this).

## Usage

Import components directly from `@temir/ui`:

```tsx
import { Button } from '@temir/ui';

export default function MyPage() {
  return <Button>Click me</Button>;
}
```

## Storybook

This package uses [Storybook](https://storybook.js.org/) for component development and documentation.

### Running Storybook

From the repository root:

```bash
pnpm --filter @temir/ui storybook
```

This will start Storybook on `http://localhost:6006`.

### Creating Stories

Create a `.stories.tsx` file next to your component:

```tsx
// src/components/ui/button.stories.tsx
import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './button';

const meta = {
  title: 'UI/Button',
  component: Button,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { children: 'Button' },
};
```

### Building Storybook

To build a static version of Storybook:

```bash
pnpm --filter @temir/ui build-storybook
```

The output will be in `storybook-static/`.
