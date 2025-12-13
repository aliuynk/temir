'use client';

import { useEffect } from 'react';
import {
  Card,
  CardContent,
  Input,
  Label,
  Textarea,
  Badge,
  Checkbox,
} from '@ac/ui';
import { useBuilderStore } from '@/stores/builder-store';
import { generateHelperId } from '@ac/api-client';

/**
 * Step: Basics
 *
 * Collect basic helper information:
 * - Name and ID
 * - Description
 * - Categories
 * - Supported surfaces
 */

const CATEGORIES = [
  { value: 'productivity', label: 'Productivity' },
  { value: 'finance', label: 'Finance' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'sales', label: 'Sales' },
  { value: 'development', label: 'Development' },
  { value: 'data', label: 'Data & Analytics' },
  { value: 'communication', label: 'Communication' },
  { value: 'automation', label: 'Automation' },
  { value: 'ai', label: 'AI & ML' },
  { value: 'other', label: 'Other' },
];

const SURFACES = [
  { value: 'api', label: 'API', description: 'Programmatic access via REST API' },
  { value: 'slack', label: 'Slack', description: 'Slack commands and bots' },
  { value: 'hosted', label: 'Hosted', description: 'White-label web apps' },
  { value: 'embed', label: 'Embed', description: 'Embeddable widgets' },
  { value: 'notion', label: 'Notion', description: 'Notion integrations' },
] as const;

type Surface = (typeof SURFACES)[number]['value'];

export function StepBasics() {
  const { draft, updateDraft, markStepComplete } = useBuilderStore();

  const name = (draft.name as string) || '';
  const description = (draft.description as string) || '';
  const longDescription = (draft.long_description as string) || '';
  const categories = (draft.categories as string[]) || [];
  const surfaces = (draft.surfaces as Surface[] | undefined) ?? (['api'] as Surface[]);

  // Auto-generate helper ID from name
  useEffect(() => {
    if (name && !draft.name) {
      const id = generateHelperId(name);
      updateDraft({ name: id });
    }
  }, [name, draft.name, updateDraft]);

  // Mark step complete when required fields are filled
  useEffect(() => {
    if (name && description && surfaces.length > 0) {
      markStepComplete('basics');
    }
  }, [name, description, surfaces.length, markStepComplete]);

  const toggleCategory = (category: string) => {
    const newCategories = categories.includes(category)
      ? categories.filter((c) => c !== category)
      : [...categories, category];
    updateDraft({ categories: newCategories });
  };

  const toggleSurface = (surface: Surface) => {
    const newSurfaces = surfaces.includes(surface)
      ? surfaces.filter((s) => s !== surface)
      : [...surfaces, surface];
    // Ensure at least one surface is selected
    if (newSurfaces.length > 0) {
      updateDraft({ surfaces: newSurfaces });
    }
  };

  return (
    <div className="space-y-8">
      {/* Name & Description */}
      <section className="space-y-6">
        <div>
          <h3 className="text-lg font-semibold">Basic Information</h3>
          <p className="text-sm text-muted-foreground">
            Give your helper a name and describe what it does.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="helper-name">
              Helper Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="helper-name"
              value={name}
              onChange={(e) => updateDraft({ name: generateHelperId(e.target.value) })}
              placeholder="my-awesome-helper"
              pattern="[a-z0-9-]+"
            />
            <p className="text-xs text-muted-foreground">
              This will be your helper's unique ID. Use lowercase letters, numbers, and hyphens.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="helper-version">Version</Label>
            <Input
              id="helper-version"
              value={(draft.version as string) || '0.1.0'}
              onChange={(e) => updateDraft({ version: e.target.value })}
              placeholder="0.1.0"
            />
            <p className="text-xs text-muted-foreground">
              Semantic version (e.g., 1.0.0)
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="helper-description">
            Short Description <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id="helper-description"
            value={description}
            onChange={(e) => updateDraft({ description: e.target.value })}
            placeholder="A brief description of what your helper does..."
            rows={2}
            maxLength={200}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Shown in marketplace listings</span>
            <span>{description.length}/200</span>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="helper-long-description">Detailed Description</Label>
          <Textarea
            id="helper-long-description"
            value={longDescription}
            onChange={(e) => updateDraft({ long_description: e.target.value })}
            placeholder="Provide a comprehensive description of your helper, including use cases, features, and any prerequisites..."
            rows={5}
            maxLength={2000}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Shown on detail page (markdown supported)</span>
            <span>{longDescription.length}/2000</span>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold">Categories</h3>
          <p className="text-sm text-muted-foreground">
            Select categories to help users discover your helper.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((category) => (
            <Badge
              key={category.value}
              variant={categories.includes(category.value) ? 'default' : 'outline'}
              className="cursor-pointer transition-colors hover:bg-primary/80"
              onClick={() => toggleCategory(category.value)}
            >
              {category.label}
            </Badge>
          ))}
        </div>
      </section>

      {/* Surfaces */}
      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold">
            Supported Surfaces <span className="text-destructive">*</span>
          </h3>
          <p className="text-sm text-muted-foreground">
            Choose where users can access your helper.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SURFACES.map((surface) => (
            <Card
              key={surface.value}
              className={`cursor-pointer transition-colors ${
                surfaces.includes(surface.value)
                  ? 'border-primary bg-primary/5'
                  : 'hover:border-primary/50'
              }`}
              onClick={() => toggleSurface(surface.value)}
            >
              <CardContent className="flex items-start gap-3 p-4">
                <Checkbox
                  checked={surfaces.includes(surface.value)}
                  onCheckedChange={() => toggleSurface(surface.value)}
                />
                <div>
                  <p className="font-medium">{surface.label}</p>
                  <p className="text-xs text-muted-foreground">{surface.description}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

