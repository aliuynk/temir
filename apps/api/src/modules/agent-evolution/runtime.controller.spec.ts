import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { RuntimeMemoryUpsertDto } from './runtime.controller';

describe('RuntimeMemoryUpsertDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
  });

  it('preserves arbitrary value payloads when whitelist is enabled', async () => {
    const payload = {
      namespace: 'smoke',
      key: 'test-key',
      value: { status: 'ok', nested: { depth: 1 } },
      confidence: 0.9,
    };

    const result = await pipe.transform(payload, {
      type: 'body',
      metatype: RuntimeMemoryUpsertDto,
    });

    expect(result).toBeInstanceOf(RuntimeMemoryUpsertDto);
    expect(result).toMatchObject(payload);
  });

  it('rejects requests that omit the value field', async () => {
    await expect(
      pipe.transform(
        {
          namespace: 'smoke',
          key: 'test-key',
        },
        {
          type: 'body',
          metatype: RuntimeMemoryUpsertDto,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
