import { startObservability } from './observability/otel';

async function run() {
  // Start OTEL before loading Temporal runtime modules so auto-instrumentation can patch first.
  await startObservability();
  const { runWorker } = await import('./worker-bootstrap');
  await runWorker();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
