import type { OrgWorkerConversationSummary, OrgWorkerMessageRow } from '@bridge-hive/domain';

import type { WorkerInvoiceListItem } from '@/lib/invoices';
import type { AssignmentWithShift, MarketplaceShift, Notification } from '@/lib/queries';
import type { WorkerShiftDetails } from '@/lib/rpcs';

export const APP_REVIEW_DEMO_SHIFT_ID = '00000000-0000-4000-8000-000000000001';
export const APP_REVIEW_DEMO_TIMESHEET_ID = '00000000-0000-4000-8000-000000000002';
export const APP_REVIEW_DEMO_INVOICE_ID = '00000000-0000-4000-8000-000000000003';
export const APP_REVIEW_DEMO_ENDED_SHIFT_ID = '00000000-0000-4000-8000-000000000004';
export const APP_REVIEW_DEMO_PAID_INVOICE_ID = '00000000-0000-4000-8000-000000000005';
export const APP_REVIEW_DEMO_CONVERSATION_ID = '00000000-0000-4000-8000-000000000006';
export const APP_REVIEW_DEMO_ORG_ID = '00000000-0000-4000-8000-0000000000d0';
export const APP_REVIEW_DEMO_UPCOMING_ASSIGNMENT_ID = '00000000-0000-4000-8000-0000000000d2';
export const APP_REVIEW_DEMO_ENDED_ASSIGNMENT_ID = '00000000-0000-4000-8000-0000000000d3';

export type AppReviewDemoShift = {
  id: string;
  label: string;
  title: string;
  organization_name: string;
  location_name: string;
  required_role: string;
  starts_at: string;
  ends_at: string;
  hourly_rate_minor: number;
  currency: string;
  status: string;
  actions_allowed: boolean;
  claimed?: boolean;
  assignment_status?: string;
  submitted_minutes?: number | null;
};

export type AppReviewDemoInvoice = {
  id: string;
  label: string;
  invoice_number?: string;
  status: string;
  amount_minor: number;
  currency: string;
  due_at: string;
  paid_at?: string | null;
  actions_allowed: boolean;
  checkout_allowed: boolean;
  demonstration_payment_allowed?: boolean;
};

export type AppReviewDemoCatalog = {
  banner: { title: string; body: string };
  shift: AppReviewDemoShift;
  ended_shift?: AppReviewDemoShift;
  timesheet: {
    id: string;
    label: string;
    status: string;
    submitted_minutes: number;
    approved_minutes: number;
    actions_allowed: boolean;
  };
  invoice: AppReviewDemoInvoice;
  paid_invoice?: AppReviewDemoInvoice;
  conversation?: {
    id: string;
    organization_id: string;
    organization_name: string;
    unread_count: number;
    last_message_at?: string | null;
    last_message_preview?: string | null;
    last_sender_kind?: 'worker' | 'organization_staff' | null;
  };
  notifications?: Array<{
    id: string;
    type: string;
    title: string;
    body: string;
    data: Record<string, unknown>;
    created_at: string;
  }>;
  payment_method?: {
    saved: boolean;
    label: string;
    brand: string;
    last4: string;
    exp_month: number;
    exp_year: number;
    real_authorization: boolean;
  };
};

export function isAppReviewDemoShiftId(id: string | null | undefined): boolean {
  return id === APP_REVIEW_DEMO_SHIFT_ID || id === APP_REVIEW_DEMO_ENDED_SHIFT_ID;
}

export function isAppReviewDemoInvoiceId(id: string | null | undefined): boolean {
  return id === APP_REVIEW_DEMO_INVOICE_ID || id === APP_REVIEW_DEMO_PAID_INVOICE_ID;
}

export function isAppReviewDemoConversationId(id: string | null | undefined): boolean {
  return id === APP_REVIEW_DEMO_CONVERSATION_ID;
}

export function demoNotificationRoute(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const shiftId =
    typeof record.shiftId === 'string'
      ? record.shiftId
      : typeof record.shift_id === 'string'
        ? record.shift_id
        : null;
  if (shiftId && isAppReviewDemoShiftId(shiftId)) return `/shifts/${shiftId}`;
  const invoiceId =
    typeof record.invoiceId === 'string'
      ? record.invoiceId
      : typeof record.invoice_id === 'string'
        ? record.invoice_id
        : null;
  if (invoiceId && isAppReviewDemoInvoiceId(invoiceId)) return `/invoices/${invoiceId}`;
  const conversationId =
    typeof record.conversationId === 'string'
      ? record.conversationId
      : typeof record.conversation_id === 'string'
        ? record.conversation_id
        : null;
  if (conversationId && isAppReviewDemoConversationId(conversationId)) {
    return `/messages/${conversationId}`;
  }
  return null;
}

function demoShiftFromCatalog(
  shift: AppReviewDemoShift,
): MarketplaceShift {
  const now = new Date().toISOString();
  return {
    id: shift.id,
    title: shift.title,
    organization_id: APP_REVIEW_DEMO_ORG_ID,
    location_id: '00000000-0000-4000-8000-0000000000d1',
    ward_id: null,
    starts_at: shift.starts_at,
    ends_at: shift.ends_at,
    break_minutes: 30,
    rate_minor: shift.hourly_rate_minor,
    currency: shift.currency,
    required_role: shift.required_role as MarketplaceShift['required_role'],
    required_positions: 1,
    status: 'published',
    notes: shift.label,
    acceptance_deadline: null,
    created_at: now,
    updated_at: now,
    created_by: null,
    creation_batch_id: null,
    open_positions: shift.claimed ? 0 : 1,
    filled_positions: shift.claimed ? 1 : 0,
    availability_known: true,
    availability_error: null,
    location_name: shift.location_name,
    ward_name: null,
    organization_name: shift.organization_name,
  };
}

export function marketplaceShiftFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
): MarketplaceShift {
  return demoShiftFromCatalog(catalog.shift);
}

export function marketplaceShiftsFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
): MarketplaceShift[] {
  return [demoShiftFromCatalog(catalog.shift)];
}

export function demoShiftById(
  catalog: AppReviewDemoCatalog,
  id: string,
): AppReviewDemoShift | null {
  if (catalog.shift.id === id) return catalog.shift;
  if (catalog.ended_shift?.id === id) return catalog.ended_shift;
  return null;
}

export function workerShiftDetailsFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
  shiftId: string = catalog.shift.id,
): WorkerShiftDetails {
  const s = demoShiftById(catalog, shiftId) ?? catalog.shift;
  return {
    shift_id: s.id,
    organization_name: s.organization_name,
    location_name: s.location_name,
    ward_name: null,
    title: s.title,
    starts_at: s.starts_at,
    ends_at: s.ends_at,
    rate_minor: s.hourly_rate_minor,
    currency: s.currency,
    required_role: s.required_role,
    status: s.status,
    notes: s.label,
    break_minutes: 30,
    acceptance_deadline: null,
    required_positions: 1,
    open_positions: s.claimed ? 0 : 1,
    availability_known: true,
    availability_error: null,
    location_address_line1: null,
    location_address_line2: null,
    location_city: null,
    location_postal_code: null,
    location_country_code: null,
    location_latitude: null,
    location_longitude: null,
  };
}

function invoiceFromDemo(
  inv: AppReviewDemoInvoice,
  catalog: AppReviewDemoCatalog,
  workerId: string,
): WorkerInvoiceListItem {
  const shift = catalog.ended_shift ?? catalog.shift;
  const ts = catalog.timesheet;
  const now = new Date().toISOString();
  const gross =
    Math.round((ts.approved_minutes / 60) * shift.hourly_rate_minor) ||
    inv.amount_minor * 10;
  const paid = inv.status === 'paid';
  return {
    id: inv.id,
    worker_id: workerId,
    organization_id: APP_REVIEW_DEMO_ORG_ID,
    assignment_id: APP_REVIEW_DEMO_ENDED_ASSIGNMENT_ID,
    timesheet_id: ts.id,
    invoice_number: inv.invoice_number ?? (paid ? 'DEMO-INV-002' : 'DEMO-INV-001'),
    status: inv.status as WorkerInvoiceListItem['status'],
    commission_amount_minor: inv.amount_minor,
    commission_rate_bps: 1000,
    gross_amount_minor: gross,
    rate_minor: shift.hourly_rate_minor,
    approved_minutes: ts.approved_minutes,
    currency: inv.currency,
    due_at: inv.due_at,
    issued_at: now,
    paid_at: paid ? inv.paid_at ?? now : null,
    past_due_at: null,
    void_reason: null,
    voided_at: null,
    provider_name: 'demo',
    provider_metadata: { demonstration: true },
    stripe_checkout_session_id: null,
    stripe_customer_id: null,
    stripe_payment_intent_id: null,
    created_at: now,
    updated_at: now,
    organizations: {
      display_name: shift.organization_name,
      legal_name: shift.organization_name,
    },
    shift_assignments: {
      shifts: {
        title: `${inv.label}: ${shift.title}`,
        starts_at: shift.starts_at,
        ends_at: shift.ends_at,
      },
    },
  };
}

export function invoiceListItemFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
  workerId: string,
  invoiceId: string = catalog.invoice.id,
): WorkerInvoiceListItem {
  if (catalog.paid_invoice && invoiceId === catalog.paid_invoice.id) {
    return invoiceFromDemo(catalog.paid_invoice, catalog, workerId);
  }
  return invoiceFromDemo(catalog.invoice, catalog, workerId);
}

export function invoiceListFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
  workerId: string,
): WorkerInvoiceListItem[] {
  const rows = [invoiceFromDemo(catalog.invoice, catalog, workerId)];
  if (catalog.paid_invoice) {
    rows.push(invoiceFromDemo(catalog.paid_invoice, catalog, workerId));
  }
  return rows;
}

function assignmentFromDemoShift(
  shift: AppReviewDemoShift,
  workerId: string,
  assignmentId: string,
  status: AssignmentWithShift['status'],
): AssignmentWithShift {
  const now = new Date().toISOString();
  return {
    id: assignmentId,
    shift_id: shift.id,
    worker_id: workerId,
    status,
    accepted_at: now,
    cancellation_reason: null,
    check_in_at: null,
    check_out_at: null,
    created_at: now,
    updated_at: now,
    shifts: {
      id: shift.id,
      organization_id: APP_REVIEW_DEMO_ORG_ID,
      title: `${shift.label}: ${shift.title}`,
      starts_at: shift.starts_at,
      ends_at: shift.ends_at,
      rate_minor: shift.hourly_rate_minor,
      currency: shift.currency,
      required_role: shift.required_role as MarketplaceShift['required_role'],
      status: 'published',
      break_minutes: 30,
      location_name: shift.location_name,
      ward_name: null,
      organization_name: shift.organization_name,
    },
  };
}

export function assignmentsFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
  workerId: string,
): AssignmentWithShift[] {
  const rows: AssignmentWithShift[] = [];
  if (catalog.shift.claimed) {
    rows.push(
      assignmentFromDemoShift(
        catalog.shift,
        workerId,
        APP_REVIEW_DEMO_UPCOMING_ASSIGNMENT_ID,
        'accepted',
      ),
    );
  }
  if (catalog.ended_shift) {
    rows.push(
      assignmentFromDemoShift(
        catalog.ended_shift,
        workerId,
        APP_REVIEW_DEMO_ENDED_ASSIGNMENT_ID,
        (catalog.ended_shift.assignment_status as AssignmentWithShift['status']) ??
          'accepted',
      ),
    );
  }
  return rows;
}

export function demoAssignmentForShift(
  catalog: AppReviewDemoCatalog,
  workerId: string,
  shiftId: string,
): AssignmentWithShift | null {
  return (
    assignmentsFromDemoCatalog(catalog, workerId).find((row) => row.shift_id === shiftId) ??
    null
  );
}

export function conversationFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
  workerId: string,
): OrgWorkerConversationSummary | null {
  const conversation = catalog.conversation;
  if (!conversation) return null;
  return {
    id: conversation.id,
    organizationId: conversation.organization_id,
    workerId,
    organizationName: conversation.organization_name,
    lastMessageAt: conversation.last_message_at ?? null,
    lastMessagePreview: conversation.last_message_preview ?? null,
    lastSenderKind: conversation.last_sender_kind ?? null,
    unreadCount: conversation.unread_count ?? 0,
  };
}

export function notificationsFromDemoCatalog(
  catalog: AppReviewDemoCatalog,
  workerId: string,
): Notification[] {
  return (catalog.notifications ?? []).map((item) => ({
    id: item.id,
    user_id: workerId,
    type: item.type,
    title: item.title,
    body: item.body,
    data: item.data as Notification['data'],
    read_at: null,
    created_at: item.created_at,
  }));
}

export function messagesFromDemoPayload(
  payload: unknown,
  conversationId: string,
): OrgWorkerMessageRow[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const item = row as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.body !== 'string') return [];
    return [
      {
        id: item.id,
        conversationId,
        senderUserId: typeof item.sender_user_id === 'string' ? item.sender_user_id : '',
        senderKind: item.sender_kind === 'worker' ? 'worker' : 'organization_staff',
        body: item.body,
        clientMessageId: item.id,
        createdAt: typeof item.created_at === 'string' ? item.created_at : new Date().toISOString(),
        senderName: typeof item.sender_name === 'string' ? item.sender_name : null,
      },
    ];
  });
}

type AppReviewDemoCatalogListener = () => void;

const appReviewDemoCatalogListeners = new Set<AppReviewDemoCatalogListener>();
let publishedAppReviewDemoCatalog: AppReviewDemoCatalog | null = null;

export function getPublishedAppReviewDemoCatalog(): AppReviewDemoCatalog | null {
  return publishedAppReviewDemoCatalog;
}

export function publishAppReviewDemoCatalog(catalog: AppReviewDemoCatalog): void {
  publishedAppReviewDemoCatalog = catalog;
  for (const listener of appReviewDemoCatalogListeners) {
    listener();
  }
}

export function subscribeAppReviewDemoCatalog(
  listener: AppReviewDemoCatalogListener,
): () => void {
  appReviewDemoCatalogListeners.add(listener);
  return () => {
    appReviewDemoCatalogListeners.delete(listener);
  };
}

export function resetPublishedAppReviewDemoCatalogForTests(): void {
  publishedAppReviewDemoCatalog = null;
  appReviewDemoCatalogListeners.clear();
}

async function demoRpc<T>(
  name: string,
  args?: Record<string, unknown>,
): Promise<{ data: T | null; error?: string }> {
  const { supabase } = await import('@/lib/supabase');
  const { data, error } = await supabase.rpc(name as never, (args ?? {}) as never);
  if (error) return { data: null, error: error.message };
  return { data: data as T };
}

export async function fetchAppReviewDemoCatalog(): Promise<{
  data: AppReviewDemoCatalog | null;
  error?: string;
}> {
  return demoRpc<AppReviewDemoCatalog>('get_app_review_demo_catalog');
}

export async function claimAppReviewDemoShift(shiftId: string) {
  return demoRpc<AppReviewDemoCatalog>('claim_app_review_demo_shift', {
    p_shift_id: shiftId,
  });
}

export async function submitAppReviewDemoHours(shiftId: string, minutes: number) {
  return demoRpc<AppReviewDemoCatalog>('submit_app_review_demo_hours', {
    p_shift_id: shiftId,
    p_submitted_minutes: minutes,
  });
}

export async function completeAppReviewDemoPayment(invoiceId: string) {
  const result = await demoRpc<AppReviewDemoCatalog>('complete_app_review_demo_payment', {
    p_invoice_id: invoiceId,
  });
  if (result.data && !result.error) {
    publishAppReviewDemoCatalog(result.data);
  }
  return result;
}

export async function saveAppReviewDemoPaymentMethod() {
  return demoRpc<AppReviewDemoCatalog>('save_app_review_demo_payment_method');
}

export async function listAppReviewDemoMessages() {
  return demoRpc<unknown>('list_app_review_demo_messages');
}

export async function sendAppReviewDemoMessage(body: string) {
  return demoRpc<{ id: string }>('send_app_review_demo_message', { p_body: body });
}

export async function markAppReviewDemoConversationRead() {
  return demoRpc<null>('mark_app_review_demo_conversation_read');
}
