import { Controller, Get, UseGuards } from '@nestjs/common';

import { RunTokenService } from './run-token.service';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';

@Controller('internal/keys')
@UseGuards(InternalTokenGuard)
export class RunTokenKeysController {
  constructor(private readonly runTokens: RunTokenService) {}

  @Get('jwks')
  async getJwks() {
    return this.runTokens.getJwks();
  }
}
