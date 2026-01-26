import { RUNS_TASK_QUEUE } from '@temir/temporal-contracts';
import { NativeConnection, Runtime, Worker } from '@temporalio/worker';

import * as activities from './activities';
import { temporalLogger } from './observability/logger';
import { shutdownObservability, startObservability } from './observability/otel';
import { shutdownSentry, startSentry } from './observability/sentry';

async function run() {
  await startSentry();
  const otel = await startObservability();

  Runtime.install({ logger: temporalLogger });

  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const namespace = process.env.TEMPORAL_NAMESPACE || 'default';
  const taskQueue = process.env.TEMPORAL_TASK_QUEUE || RUNS_TASK_QUEUE;
  const apiKey = process.env.TEMPORAL_API_KEY;
  const tlsCertPem = process.env.TEMPORAL_TLS_CERT;
  const tlsKeyPem = process.env.TEMPORAL_TLS_KEY;
  const isCloudAddress = address.includes('.tmprl.cloud') || address.includes('.api.temporal.io');

  const tls =
    tlsCertPem && tlsKeyPem
      ? { clientCertPair: { crt: Buffer.from(tlsCertPem), key: Buffer.from(tlsKeyPem) } }
      : apiKey || isCloudAddress
        ? true
        : undefined;

  const authMode = tlsCertPem && tlsKeyPem ? 'mTLS' : apiKey ? 'apiKey' : 'none';
  temporalLogger.info('Initializing Temporal worker', {
    address,
    namespace,
    taskQueue,
    authMode,
    tlsEnabled: Boolean(tls),
  });

  const connection = await NativeConnection.connect({
    address,
    tls,
    apiKey,
  });

  const worker = await Worker.create({
    connection,
    namespace,
    workflowsPath: require.resolve('./workflows'),
    activities,
    taskQueue,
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
  console.error(err);
  process.exit(1);
});
