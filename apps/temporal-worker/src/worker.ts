import { NativeConnection, Runtime, Worker } from '@temporalio/worker';

import { RUNS_TASK_QUEUE } from '@ac/temporal-contracts';

import * as activities from './activities';
import { shutdownObservability, startObservability } from './observability/otel';
import { shutdownSentry, startSentry } from './observability/sentry';
import { temporalLogger } from './observability/logger';

async function run() {
  await startSentry();
  const otel = await startObservability();

  Runtime.install({ logger: temporalLogger });

  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const connection = await NativeConnection.connect({ address });

  const worker = await Worker.create({
    connection,
    workflowsPath: require.resolve('./workflows'),
    activities,
    taskQueue: process.env.TEMPORAL_TASK_QUEUE || RUNS_TASK_QUEUE,
  });

  const stop = async () => {
    await worker.shutdown();
    await shutdownObservability();
    await shutdownSentry();
  };

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  await worker.run();
  await otel?.shutdown();
}

run().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
