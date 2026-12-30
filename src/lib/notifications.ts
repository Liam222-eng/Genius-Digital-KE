export type SubmissionNotificationType = 'enquiry' | 'quote' | 'cyber' | 'cyber_service';

export interface SubmissionNotificationPayload {
  type: SubmissionNotificationType;
  referenceId: string;
  fullName: string;
  email?: string;
  phone?: string;
  organisation?: string;
  subject?: string;
  message?: string;
  projectTitle?: string;
  projectType?: string;
  estimatedBudget?: string;
  preferredContact?: string;
  totalKes?: number;
  servicesSummary?: string;
  serviceTitle?: string;
  serviceCategory?: string;
  documentsNote?: string;
  preferredTimeframe?: string;
  targetUrl?: string;
  authorizationConfirmed?: boolean;
}

/**
 * Triggers a best-effort server-side Resend notification email after a submission
 * has already been persisted to Firestore. Never throws and never blocks the user flow.
 */
export function notifySubmissionInBackground(payload: SubmissionNotificationPayload): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  void fetch('/api/notifications/submission', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Notification delivery is strictly best-effort; Firestore already holds the record.
  });
}
