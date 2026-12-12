import { CreditNoteDocument, InvoiceDocument } from '../emission/emission.types';

/**
 * Row lifecycle: pending -> sent (provider took it, DIAN verdict not yet attached)
 * -> validated | rejected. `failed` = needs a person (reconciliation view).
 * A `sent` row is never re-emitted: that would burn a consecutive.
 */
export type OutboxStatus = 'pending' | 'sent' | 'validated' | 'rejected' | 'failed';

export type OutboxDocumentType = 'invoice' | 'credit_note';

/** The part of a document the caller provides; numbering, date and issuer data are added at send time. */
type Draft<D> = Omit<D, 'type' | 'prefix' | 'number' | 'resolution' | 'softwareManufacturer'>;
export type InvoiceDraft = Draft<InvoiceDocument>;
export type CreditNoteDraft = Draft<CreditNoteDocument>;
export type OutboxDraft = InvoiceDraft | CreditNoteDraft;

export interface EnqueueDocumentInput {
  companyId: string;
  type: 'invoice' | 'credit_note';
  draft: InvoiceDraft | CreditNoteDraft;
}
