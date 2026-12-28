import 'server-only';

import type { CommissionDocumentSnapshot, CommissionReceiptRecord } from '@bridge-hive/domain';

import {
  buildCommissionInvoiceIssuedEmail,
  buildCommissionPaymentCompletedEmail,
} from '@/lib/documents/commission-emails';
import {
  renderCommissionInvoicePdf,
  renderCommissionReceiptPdf,
} from '@/lib/documents/commission-documents';
import { sendResendEmail } from '@/lib/email/resend';

export type DeliveryJob = {
  id: string;
  invoiceId: string;
  kind: 'invoice_issued' | 'payment_completed';
  recipientEmail: string;
  locale: 'en' | 'el';
  idempotencyKey: string;
  snapshot: CommissionDocumentSnapshot;
  receipt: CommissionReceiptRecord | null;
};

export type DeliveryStore = {
  markSent: (id: string, providerReference: string | null) => Promise<void>;
  markFailed: (id: string, error: string, ambiguous: boolean) => Promise<void>;
};

/**
 * Sends one claimed delivery. Provider or PDF failure is recorded on the job
 * and must not change invoice settlement or billing standing.
 * Resend idempotency reduces duplicates; it does not make delivery exactly-once.
 */
export async function dispatchCommissionDocumentDelivery(
  job: DeliveryJob,
  store: DeliveryStore,
): Promise<'sent' | 'failed' | 'ambiguous'> {
  try {
    if (job.recipientEmail === 'missing-verified-email' || !job.recipientEmail.includes('@')) {
      await store.markFailed(job.id, 'verified_email_required', false);
      return 'failed';
    }

    const firstName = job.snapshot.workerBillingName.split(/\s+/)[0] || 'there';
    const invoicePdf = await renderCommissionInvoicePdf(job.snapshot);
    const attachments = [
      {
        filename: `${job.snapshot.invoiceNumber}.pdf`,
        content: Buffer.from(invoicePdf).toString('base64'),
      },
    ];

    let message;
    if (job.kind === 'payment_completed') {
      if (!job.receipt || job.snapshot.status !== 'paid') {
        throw new Error('receipt_requires_settled_invoice');
      }
      const receiptPdf = await renderCommissionReceiptPdf(job.receipt, { snapshot: job.snapshot });
      attachments.push({
        filename: `${job.receipt.receiptNumber}.pdf`,
        content: Buffer.from(receiptPdf).toString('base64'),
      });
      message = buildCommissionPaymentCompletedEmail({
        snapshot: job.snapshot,
        receipt: job.receipt,
        locale: job.locale,
        firstName,
      });
    } else {
      message = buildCommissionInvoiceIssuedEmail({
        snapshot: job.snapshot,
        locale: job.locale,
        firstName,
      });
    }

    const result = await sendResendEmail({
      to: job.recipientEmail,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments,
      idempotencyKey: job.idempotencyKey,
    });

    if (!result.ok) {
      const ambiguous = /failed|HTTP 5|timeout/i.test(result.error);
      await store.markFailed(job.id, result.error, ambiguous);
      return ambiguous ? 'ambiguous' : 'failed';
    }

    await store.markSent(job.id, result.id);
    return 'sent';
  } catch (error) {
    const message = error instanceof Error ? error.message : 'document_dispatch_failed';
    await store.markFailed(job.id, message, false);
    return 'failed';
  }
}

export function documentEmailDispatchRefusalReason(): string | null {
  if (process.env.VERCEL_ENV === 'preview') return 'preview_isolation';
  if (process.env.WORKER_INVOICE_DOCUMENT_EMAIL_CRON !== '1') {
    return 'WORKER_INVOICE_DOCUMENT_EMAIL_CRON not enabled';
  }
  return null;
}
