'use client';

import * as React from 'react';
import { cn } from '../../utils';
import { Skeleton } from './skeleton';

// ============================================================================
// Metric Chart Types
// ============================================================================

interface DataPoint {
    name: string;
    value: number;
    [key: string]: string | number;
}

type ChartType = 'area' | 'bar' | 'line';

// ============================================================================
// Metric Chart Component
// ============================================================================

interface MetricChartProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Chart type */
    type?: ChartType;
    /** Data points to render */
    data: DataPoint[];
    /** Chart height in pixels */
    height?: number;
    /** Primary color (CSS color or HSL variable) */
    color?: string;
    /** Show grid lines */
    showGrid?: boolean;
    /** Show tooltip on hover */
    showTooltip?: boolean;
    /** Show X-axis labels */
    showXAxis?: boolean;
    /** Show Y-axis labels */
    showYAxis?: boolean;
    /** Gradient fill for area charts */
    gradient?: boolean;
    /** Loading state */
    loading?: boolean;
    /** Data key for multi-series data */
    dataKey?: string;
}

/**
 * Lightweight chart component for metrics display.
 * 
 * Note: This is a simplified implementation using SVG.
 * For production use with complex data, consider using Recharts:
 * 
 * ```tsx
 * import { ResponsiveContainer, AreaChart, Area } from 'recharts';
 * ```
 */
function MetricChart({
    type = 'area',
    data,
    height = 120,
    color = 'hsl(var(--primary))',
    showGrid = false,
    showTooltip = true,
    showXAxis = false,
    showYAxis = false,
    gradient = true,
    loading = false,
    dataKey = 'value',
    className,
    ...props
}: MetricChartProps) {
    const containerRef = React.useRef<HTMLDivElement>(null);
    const [width, setWidth] = React.useState(300);
    const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);

    // Responsive width
    React.useEffect(() => {
        if (!containerRef.current) return;

        const observer = new ResizeObserver((entries) => {
            for (const entry of entries) {
                setWidth(entry.contentRect.width);
            }
        });

        observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, []);

    if (loading) {
        return (
            <div
                className={cn('relative', className)}
                style={{ height }}
                {...props}
            >
                <Skeleton className="absolute inset-0 rounded-lg" shimmer />
            </div>
        );
    }

    if (!data || data.length === 0) {
        return (
            <div
                className={cn(
                    'flex items-center justify-center text-muted-foreground text-sm',
                    className
                )}
                style={{ height }}
                {...props}
            >
                No data available
            </div>
        );
    }

    const values = data.map(d => d[dataKey] as number);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;

    const padding = { top: 10, right: 10, bottom: showXAxis ? 24 : 10, left: showYAxis ? 40 : 10 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // Generate path points
    const points = data.map((d, i) => ({
        x: padding.left + (i / (data.length - 1)) * chartWidth,
        y: padding.top + chartHeight - ((d[dataKey] as number - min) / range) * chartHeight,
        value: d[dataKey] as number,
        name: d.name,
    }));

    // Create path string
    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ');
    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    const areaPath = firstPoint && lastPoint
        ? `${linePath} L ${lastPoint.x},${padding.top + chartHeight} L ${firstPoint.x},${padding.top + chartHeight} Z`
        : '';

    // Generate gradient ID unique to this instance
    const gradientId = React.useId();

    return (
        <div
            ref={containerRef}
            className={cn('relative select-none', className)}
            style={{ height }}
            {...props}
        >
            <svg width="100%" height={height} className="overflow-visible">
                <defs>
                    {gradient && (
                        <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor={color} stopOpacity="0.4" />
                            <stop offset="100%" stopColor={color} stopOpacity="0.05" />
                        </linearGradient>
                    )}
                </defs>

                {/* Grid lines */}
                {showGrid && (
                    <g className="text-border">
                        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
                            <line
                                key={ratio}
                                x1={padding.left}
                                y1={padding.top + chartHeight * ratio}
                                x2={padding.left + chartWidth}
                                y2={padding.top + chartHeight * ratio}
                                stroke="currentColor"
                                strokeDasharray="4,4"
                                opacity={0.3}
                            />
                        ))}
                    </g>
                )}

                {/* Area fill */}
                {(type === 'area' || type === 'line') && (
                    <path
                        d={areaPath}
                        fill={gradient ? `url(#${gradientId})` : 'none'}
                        className="transition-all duration-200"
                    />
                )}

                {/* Line or area stroke */}
                {(type === 'area' || type === 'line') && (
                    <path
                        d={linePath}
                        fill="none"
                        stroke={color}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="transition-all duration-200"
                    />
                )}

                {/* Bar chart */}
                {type === 'bar' && (
                    <g>
                        {points.map((point, i) => {
                            const barWidth = (chartWidth / data.length) * 0.6;
                            const barHeight = (point.value - min) / range * chartHeight;
                            return (
                                <rect
                                    key={i}
                                    x={point.x - barWidth / 2}
                                    y={padding.top + chartHeight - barHeight}
                                    width={barWidth}
                                    height={barHeight}
                                    fill={color}
                                    rx={3}
                                    className={cn(
                                        'transition-all duration-150',
                                        hoveredIndex === i && 'opacity-80'
                                    )}
                                    onMouseEnter={() => setHoveredIndex(i)}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                />
                            );
                        })}
                    </g>
                )}

                {/* Data points for line/area charts */}
                {(type === 'area' || type === 'line') && showTooltip && (
                    <g>
                        {points.map((point, i) => (
                            <circle
                                key={i}
                                cx={point.x}
                                cy={point.y}
                                r={hoveredIndex === i ? 5 : 3}
                                fill="hsl(var(--background))"
                                stroke={color}
                                strokeWidth={2}
                                className="transition-all duration-150 cursor-pointer"
                                onMouseEnter={() => setHoveredIndex(i)}
                                onMouseLeave={() => setHoveredIndex(null)}
                            />
                        ))}
                    </g>
                )}

                {/* X-axis labels */}
                {showXAxis && (
                    <g className="text-muted-foreground text-[10px]">
                        {data.map((d, i) => {
                            const point = points[i];
                            if (!point) return null;
                            return (
                                <text
                                    key={i}
                                    x={point.x}
                                    y={height - 4}
                                    textAnchor="middle"
                                    fill="currentColor"
                                >
                                    {d.name}
                                </text>
                            );
                        })}
                    </g>
                )}

                {/* Y-axis labels */}
                {showYAxis && (
                    <g className="text-muted-foreground text-[10px]">
                        {[min, (min + max) / 2, max].map((val, i) => (
                            <text
                                key={i}
                                x={padding.left - 8}
                                y={padding.top + chartHeight - (chartHeight * i) / 2 + 3}
                                textAnchor="end"
                                fill="currentColor"
                            >
                                {Math.round(val).toLocaleString()}
                            </text>
                        ))}
                    </g>
                )}
            </svg>

            {/* Tooltip */}
            {showTooltip && hoveredIndex !== null && points[hoveredIndex] && (
                <div
                    className="absolute z-50 pointer-events-none"
                    style={{
                        left: points[hoveredIndex]?.x ?? 0,
                        top: (points[hoveredIndex]?.y ?? 0) - 40,
                        transform: 'translateX(-50%)',
                    }}
                >
                    <div className="bg-popover text-popover-foreground rounded-md shadow-lg border px-2 py-1 text-xs">
                        <div className="font-medium">{points[hoveredIndex]?.name}</div>
                        <div className="text-muted-foreground">
                            {points[hoveredIndex]?.value.toLocaleString()}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export { MetricChart };
export type { ChartType, DataPoint, MetricChartProps };

