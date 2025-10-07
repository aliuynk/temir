import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities/sample';

async function run() {
  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const connection = await NativeConnection.connect({ address });

  const worker = await Worker.create({
    connection,
    workflowsPath: require.resolve('./workflows/sample'),
    activities,
    taskQueue: process.env.TEMPORAL_TASK_QUEUE || 'ac-default',
  });

  await worker.run();
}

run().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});


