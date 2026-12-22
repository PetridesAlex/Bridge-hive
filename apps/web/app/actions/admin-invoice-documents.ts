'use server';

import { revalidatePath } from 'next/cache';

import { requirePlatformAdmin } from '@/lib/admin/auth';
import { createClient } from '@/lib/supabase/server';

export async function resendCommissionDocumentAction(formData: FormData): Promise<void> {
  const ctx = await requirePlatformAdmin();
  if (!ctx.capabilities.canViewFinance) {
    throw new Error('Permission denied');
  }

  const invoiceId = String(formData.get('invoiceId') ?? '');
  const kind = String(formData.get('kind') ?? '');
  if (!invoiceId || (kind !== 'invoice_issued' && kind !== 'payment_completed')) {
    throw new Error('Invalid resend request');
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc(
    'resend_worker_commission_document' as never,
    {
      p_invoice_id: invoiceId,
      p_kind: kind,
    } as never,
  );
  if (error) {
    throw new Error(error.message);
  }
  revalidatePath(`/admin/finance/${invoiceId}`);
}
