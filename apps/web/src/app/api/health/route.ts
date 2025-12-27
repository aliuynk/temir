import { NextResponse } from 'next/server';

/**
 * Health check endpoint for Kubernetes liveness/readiness probes.
 * Returns 200 OK if the application is running.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      service: 'temir-web',
      timestamp: new Date().toISOString(),
    },
    { status: 200 },
  );
}
