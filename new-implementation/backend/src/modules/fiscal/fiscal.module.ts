import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKeyGuard } from './access/api-key.guard';
import { ApiKeysController } from './access/api-keys.controller';
import { ApiKeysService } from './access/api-keys.service';
import { ApiKey } from './access/entities/api-key.entity';
import { IdempotencyKey } from './common/idempotency-key.entity';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';
import { CertificateController } from './custody/certificate.controller';
import { CertificateCustody } from './custody/certificate-custody.service';
import { FiscalCertificate } from './custody/fiscal-certificate.entity';
import { FiscalSigningLog } from './custody/signing-log.entity';
import { SigningService } from './custody/signing.service';
import { XadesSigner } from './xades/xades.signer';
import { DianClient } from './dian/dian.client';
import { PlemsiConfig } from './emission/plemsi/plemsi-config.entity';
import { PlemsiConfigController } from './emission/plemsi/plemsi-config.controller';
import { PlemsiConfigService } from './emission/plemsi/plemsi-config.service';
import { EmissionOutbox } from './outbox/outbox.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { LedgerSale } from './ledger/ledger-sale.entity';
import { SalesLedgerController, SalesLedgerStaffController } from './ledger/sales-ledger.controller';
import { SalesLedgerService } from './ledger/sales-ledger.service';
import { ReconciliationController } from './reconciliation/reconciliation.controller';
import { ReconciliationService } from './reconciliation/reconciliation.service';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { OutboxWorker } from './outbox/outbox.worker';
import { FiscalProfile } from './fiscal-profile/entities/fiscal-profile.entity';
import { FiscalProfileController } from './fiscal-profile/fiscal-profile.controller';
import { FiscalProfileService } from './fiscal-profile/fiscal-profile.service';
import { ThirdParty } from './third-parties/entities/third-party.entity';
import { ThirdPartiesController } from './third-parties/third-parties.controller';
import { ThirdPartiesService } from './third-parties/third-parties.service';

/**
 * Fiscal bounded context (DESIGN-001 §3). Boundary rule: nothing under `fiscal/`
 * imports internals of `sales`, `inventory` or `customers` (enforced in .eslintrc.json).
 * Public API: `/fiscal/v1`.
 */
@Module({
  imports: [NotificationsModule, TypeOrmModule.forFeature([ApiKey, IdempotencyKey, FiscalProfile, ThirdParty, PlemsiConfig, FiscalCertificate, FiscalSigningLog, EmissionOutbox, LedgerSale])],
  controllers: [SalesLedgerController, SalesLedgerStaffController, ReconciliationController, DocumentsController, PlemsiConfigController, CertificateController, ApiKeysController, FiscalProfileController, ThirdPartiesController],
  providers: [SalesLedgerService, ReconciliationService, DocumentsService, OutboxWorker, PlemsiConfigService, CertificateCustody, SigningService,
    XadesSigner, DianClient, ApiKeysService, ApiKeyGuard, IdempotencyInterceptor, FiscalProfileService, ThirdPartiesService],
  exports: [SigningService],
})
export class FiscalModule {}
