import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SigningService } from '../custody/signing.service';
import * as c from './dian.constants';
import {
  actionOf,
  DianRequest,
  PreparedEnvelope,
  prepareEnvelope,
} from './dian.envelope';
import { DianTransportError } from './dian.errors';
import {
  parseStatus,
  parseUpload,
  parseZipStatus,
  resultElement,
} from './dian.response';
import {
  DianCallContext,
  DianOperation,
  DianStatus,
  DianTransport,
  DianUploadResult,
  DianZip,
} from './dian.types';

/**
 * SPEC-FISC-004 T-06: DIAN web-service client. No controller, not wired into emission (T-10).
 * Every request is signed afresh through `SigningService.signPrepared`, so every request, each
 * GetStatusZip poll included, leaves one `fiscal_signing_log` row (ADR-007 control 4). Envelopes
 * are never logged. No TLS client certificate is sent: anexo 7.5 mentions mutual authentication,
 * but the 2026-11 spike was accepted without one.
 */
@Injectable()
export class DianClient {
  constructor(
    private readonly signing: SigningService,
    @Optional() private readonly transport: DianTransport = {},
  ) {}

  /** Habilitacion only (anexo 7.9.1). */
  async sendTestSet(
    ctx: DianCallContext,
    testSetId: string,
    zip: DianZip,
  ): Promise<DianUploadResult> {
    if (ctx.environment !== 'habilitacion')
      throw new Error(
        'SendTestSetAsync exists only in habilitacion (anexo 7.9.1)',
      );
    const params = [
      ['fileName', zip.fileName],
      // VERIFY: the anexo's example shows an attachment reference (cid:); inline base64 is the plain XML form of byte[].
      ['contentFile', zip.content.toString('base64')],
      ['testSetId', testSetId],
    ] as const;
    return parseUpload(
      await this.call(ctx, 'SendTestSetAsync', params, zip.fileName),
    );
  }

  /** Synchronous validation of a ZIP with exactly one document (anexo 7.10). */
  async sendBillSync(ctx: DianCallContext, zip: DianZip): Promise<DianStatus> {
    const params = [
      ['fileName', zip.fileName],
      ['contentFile', zip.content.toString('base64')],
    ] as const;
    return parseStatus(
      await this.call(ctx, 'SendBillSync', params, zip.fileName),
    );
  }

  /** One status per document of the ZIP identified by `trackId` (the ZipKey), anexo 7.12. */
  async getStatusZip(
    ctx: DianCallContext,
    trackId: string,
  ): Promise<DianStatus[]> {
    return parseZipStatus(
      await this.call(ctx, 'GetStatusZip', [['trackId', trackId]], trackId),
    );
  }

  private async call(
    ctx: DianCallContext,
    operation: DianOperation,
    params: DianRequest['params'],
    ref: string,
  ): Promise<Element> {
    const url = c.DIAN_ENDPOINTS[ctx.environment];
    if (!url) throw new Error('unknown DIAN environment');
    const id = randomUUID();
    const auth = {
      kind: 'system' as const,
      authorizationId: `dian:${id}`,
      actor: ctx.actor,
      documentRef: ctx.documentRef ?? ref,
    };
    let prepared: PreparedEnvelope | undefined;
    const { signature } = await this.signing.signPrepared(
      ctx.companyId,
      auth,
      (chain) => {
        prepared = prepareEnvelope(
          {
            operation,
            url,
            params,
            id,
            created: this.transport.now?.() ?? new Date(),
          },
          chain[0],
        );
        return prepared.signedInfo;
      },
    );
    const { status, body } = await this.post(
      url,
      operation,
      prepared!.assemble(signature.toString('base64')),
    );
    return resultElement(body, status, operation);
  }

  private async post(
    url: string,
    operation: DianOperation,
    envelope: string,
  ): Promise<{ status: number; body: string }> {
    const send = this.transport.fetch ?? fetch;
    const timeoutMs = this.transport.timeoutMs ?? c.DEFAULT_TIMEOUT_MS;
    try {
      const res = await send(url, {
        method: 'POST',
        headers: {
          'Content-Type': `application/soap+xml;charset=UTF-8;action="${actionOf(operation)}"`,
        },
        body: envelope,
        redirect: 'error', // never forward a signed request elsewhere
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { status: res.status, body: await res.text() };
    } catch (e) {
      const err = e as Error & { cause?: { code?: string } };
      if (err.name === 'TimeoutError')
        throw new DianTransportError(
          'timeout',
          `DIAN ${operation}: no answer in ${timeoutMs} ms`,
        );
      // Only the error code of the cause (ECONNREFUSED, a TLS code...): never request data.
      throw new DianTransportError(
        'network',
        `DIAN ${operation}: request failed (${err.cause?.code ?? err.name})`,
      );
    }
  }
}
