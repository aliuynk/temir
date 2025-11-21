import { Module } from '@nestjs/common';

import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { HelpersRepository } from '../runs/repositories/helpers.repository';

@Module({
  controllers: [CatalogController],
  providers: [CatalogService, HelpersRepository],
})
export class CatalogModule {}
