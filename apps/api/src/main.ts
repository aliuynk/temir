import { startObservability } from './observability/otel';

async function run() {
  // Start OTEL before loading Nest/DB modules so auto-instrumentation can patch properly.
  await startObservability();
  const { bootstrap } = await import('./server-bootstrap');
  await bootstrap();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
