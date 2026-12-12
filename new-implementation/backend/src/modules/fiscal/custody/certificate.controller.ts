import { Body, Controller, Delete, Get, HttpCode, Post, UseFilters, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBase64, IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { User } from '../../auth/entities/user.entity';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { FiscalExceptionFilter } from '../common/fiscal-exception.filter';
import { CertificateCustody } from './certificate-custody.service';

export class StoreCertificateDto {
  @ApiProperty({ description: 'Write-only. The .p12/.pfx file, base64 (max 64 KB of base64).' })
  @IsString()
  @IsBase64()
  @MinLength(1)
  @MaxLength(65536)
  p12Base64: string;

  @ApiProperty({ description: 'Write-only. Never returned.' })
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  passphrase: string;
}

/**
 * Signing certificate custody (ADR-007). `superadmin` ONLY: until the ECD (SOENAC) confirms that a
 * third party may hold and use a client's certificate (SPEC-FISC-004 T-02), only the owner's own
 * certificate may be stored, so a tenant `admin` must get 403. `@Roles` per handler: RolesGuard
 * ignores class-level metadata.
 */
@ApiTags('fiscal-v1')
@ApiBearerAuth('access-token')
@Controller('fiscal/v1/admin/certificate')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseFilters(FiscalExceptionFilter)
export class CertificateController {
  constructor(private readonly custody: CertificateCustody) {}

  @Post()
  @Roles('superadmin')
  store(@CurrentUser() user: User, @Body() dto: StoreCertificateDto) {
    return this.custody.store(user.company_id, Buffer.from(dto.p12Base64, 'base64'), dto.passphrase);
  }

  @Get()
  @Roles('superadmin')
  describe(@CurrentUser() user: User) {
    return this.custody.describe(user.company_id);
  }

  @Delete()
  @Roles('superadmin')
  @HttpCode(204)
  async revoke(@CurrentUser() user: User) {
    await this.custody.revoke(user.company_id);
  }
}
