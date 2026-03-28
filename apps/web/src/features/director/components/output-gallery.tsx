'use client';

import { useMemo, useState } from 'react';

import { Badge } from '@temir/ui/badge';
import { Button } from '@temir/ui/button';
import { Card, CardContent } from '@temir/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@temir/ui/tabs';

import { OutputRenderer } from '@/features/render-engine';
import type { RenderableOutput } from '@/features/render-engine';

interface OutputGalleryProps {
  outputs: RenderableOutput[];
  isStreaming?: boolean;
}

/**
 * OutputGallery — presents multi-model outputs in a curated layout.
 *
 * When Temir AI directs multiple models, each produces an output.
 * The gallery assembles them into a cohesive view with tabs for
 * switching between individual outputs and a composite view.
 */
export function OutputGallery({ outputs, isStreaming }: OutputGalleryProps) {
  const [view, setView] = useState<'gallery' | 'composite'>('gallery');

  const categorized = useMemo(() => {
    const images = outputs.filter((o) => o.contentType.startsWith('image/'));
    const text = outputs.filter(
      (o) => o.contentType.startsWith('text/') || o.contentType === 'application/json',
    );
    const media = outputs.filter(
      (o) => o.contentType.startsWith('audio/') || o.contentType.startsWith('video/'),
    );
    const other = outputs.filter(
      (o) =>
        !images.includes(o) &&
        !text.includes(o) &&
        !media.includes(o),
    );

    return { images, text, media, other };
  }, [outputs]);

  if (outputs.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16">
          {isStreaming ? (
            <>
              <div className="flex gap-1 mb-4">
                <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <p className="text-sm text-muted-foreground">
                Models are generating output...
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No outputs yet
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  if (outputs.length === 1) {
    return (
      <div className="animate-node-appear">
        <OutputRenderer output={outputs[0]} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* View toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">
            {outputs.length} outputs
          </span>
          {isStreaming && (
            <Badge variant="secondary" className="text-[10px] h-5 animate-pulse">
              Live
            </Badge>
          )}
        </div>
        <div className="flex gap-1">
          <Button
            variant={view === 'gallery' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setView('gallery')}
            className="text-xs h-7"
          >
            Gallery
          </Button>
          <Button
            variant={view === 'composite' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setView('composite')}
            className="text-xs h-7"
          >
            Composite
          </Button>
        </div>
      </div>

      {view === 'composite' ? (
        <CompositeView outputs={outputs} />
      ) : (
        <GalleryView categorized={categorized} />
      )}
    </div>
  );
}

function GalleryView({
  categorized,
}: {
  categorized: {
    images: RenderableOutput[];
    text: RenderableOutput[];
    media: RenderableOutput[];
    other: RenderableOutput[];
  };
}) {
  const hasMultipleCategories =
    [categorized.images, categorized.text, categorized.media, categorized.other].filter(
      (arr) => arr.length > 0,
    ).length > 1;

  if (!hasMultipleCategories) {
    const allOutputs = [
      ...categorized.images,
      ...categorized.text,
      ...categorized.media,
      ...categorized.other,
    ];

    return (
      <div className="grid gap-4 md:grid-cols-2">
        {allOutputs.map((output, i) => (
          <div key={output.id ?? i} className="animate-node-appear" style={{ animationDelay: `${i * 80}ms` }}>
            <OutputRenderer output={output} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <Tabs defaultValue="all">
      <TabsList>
        <TabsTrigger value="all">All</TabsTrigger>
        {categorized.images.length > 0 && (
          <TabsTrigger value="images">
            Images ({categorized.images.length})
          </TabsTrigger>
        )}
        {categorized.text.length > 0 && (
          <TabsTrigger value="text">
            Text ({categorized.text.length})
          </TabsTrigger>
        )}
        {categorized.media.length > 0 && (
          <TabsTrigger value="media">
            Media ({categorized.media.length})
          </TabsTrigger>
        )}
      </TabsList>

      <TabsContent value="all" className="mt-4">
        <div className="grid gap-4 md:grid-cols-2">
          {[...categorized.images, ...categorized.text, ...categorized.media, ...categorized.other].map(
            (output, i) => (
              <div key={output.id ?? i} className="animate-node-appear" style={{ animationDelay: `${i * 80}ms` }}>
                <OutputRenderer output={output} />
              </div>
            ),
          )}
        </div>
      </TabsContent>

      {categorized.images.length > 0 && (
        <TabsContent value="images" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {categorized.images.map((output, i) => (
              <div key={output.id ?? i} className="animate-node-appear">
                <OutputRenderer output={output} />
              </div>
            ))}
          </div>
        </TabsContent>
      )}

      {categorized.text.length > 0 && (
        <TabsContent value="text" className="mt-4 space-y-4">
          {categorized.text.map((output, i) => (
            <div key={output.id ?? i} className="animate-node-appear">
              <OutputRenderer output={output} />
            </div>
          ))}
        </TabsContent>
      )}

      {categorized.media.length > 0 && (
        <TabsContent value="media" className="mt-4 space-y-4">
          {categorized.media.map((output, i) => (
            <div key={output.id ?? i} className="animate-node-appear">
              <OutputRenderer output={output} />
            </div>
          ))}
        </TabsContent>
      )}
    </Tabs>
  );
}

function CompositeView({ outputs }: { outputs: RenderableOutput[] }) {
  const compositeOutput: RenderableOutput = {
    id: 'composite-root',
    contentType: 'application/vnd.temir.composite',
    data: { kind: 'parts', parts: outputs },
    label: 'Composite Result',
  };

  return <OutputRenderer output={compositeOutput} />;
}
