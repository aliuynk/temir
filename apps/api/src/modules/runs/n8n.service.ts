import { Injectable } from '@nestjs/common';

interface InvokeArgs {
  url: string;
  secret?: string;
  inputs?: Record<string, unknown>;
  headers?: Record<string, string>;
}

@Injectable()
export class N8nService {
  async invoke(args: InvokeArgs): Promise<{ status: 'ok' | 'error'; outputs?: any; error?: any }> {
    // Placeholder: just echo inputs. Real impl would POST with HMAC & headers.
    return { status: 'ok', outputs: args.inputs ?? {} };
  }
}

