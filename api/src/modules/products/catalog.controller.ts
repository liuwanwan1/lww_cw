import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BillingCycle } from '@prisma/client';
import { IsArray, IsOptional, IsString } from 'class-validator';
import { Public } from '../../common/decorators/auth.decorators';
import { CatalogService, ConfigSelection } from './catalog.service';

class QuoteDto {
  @IsArray()
  items!: Array<{ productId: string; cycle: BillingCycle; qty?: number; config?: ConfigSelection[] }>;
  @IsOptional()
  @IsString()
  couponCode?: string;
  @IsOptional()
  @IsString()
  currency?: string;
}

@ApiTags('catalog')
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('groups')
  groups() {
    return this.catalog.listGroups();
  }

  @Public()
  @Get('products/:id')
  product(@Param('id') id: string) {
    return this.catalog.getProduct(id);
  }

  @Public()
  @Post('quote')
  quote(@Body() dto: QuoteDto) {
    return this.catalog.resolveQuote(dto);
  }
}
