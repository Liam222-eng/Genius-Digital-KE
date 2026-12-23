import React from 'react';
import type { SiteSettings } from '../types/models';

interface PrivacyPageProps {
  settings: SiteSettings;
}

export function PrivacyPage({ settings }: PrivacyPageProps) {
  return (
    <div className="max-w-3xl mx-auto px-5 sm:px-8 py-14 space-y-10">
      <div className="space-y-3">
        <p className="text-sm font-medium text-[#2FA084]">Privacy & Data Notice</p>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1F6F5F]">
          How we handle visitor and enquiry data
        </h1>
        <p className="text-sm text-[#475C57]">
          Last updated: 23 December 2026 · Owner-reviewed prior to public launch.
        </p>
      </div>

      <div className="space-y-8 text-sm text-[#475C57] leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">1. What we collect</h2>
          <p>
            When you submit a quotation request, contact enquiry, or voluntarily share your details with the website assistant for follow-up, we collect only the information you provide: your name, optional organisation name, email address, phone/WhatsApp number, and project message. We never request passwords, payment card details, or M-Pesa PINs through this website.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">2. Why we collect it</h2>
          <p>
            Your details are used strictly to review your request, prepare requested KES quotations, follow up on questions you chose to escalate, and maintain an internal audit trail of quote status updates.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">3. Storage & access control</h2>
          <p>
            Submitted enquiries, quotation records, and voluntary chatbot follow-ups are stored in a protected cloud database accessible only to authenticated, authorised {settings.businessName} administrators. Public visitors cannot view or query other customers’ submissions.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">4. Retention period</h2>
          <p>
            Working retention target is <strong className="text-[#1F6F5F] tabular-nums">{settings.privacyRetentionDays} days</strong> from the last update on an enquiry or quotation record, unless a longer period is agreed for an active project or required under applicable Kenyan law.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">5. Your rights (access, correction, deletion)</h2>
          <p>
            To request access to, correction of, or deletion of personal data you have submitted to {settings.businessName}, please email{' '}
            <a href={`mailto:${settings.email}`} className="text-[#1F6F5F] underline underline-offset-2">
              {settings.email}
            </a>{' '}
            or message us on WhatsApp at {settings.whatsappDisplay}. Include your reference ID (e.g., GD-... or ENQ-...) if available so we can locate your record promptly.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">6. Chatbot notices</h2>
          <p>
            Messages typed in the website assistant are used to answer your question against our approved business guide. They are processed statelessly by our server assistant and are only stored in our database if you explicitly submit your question/contact details for human follow-up.
          </p>
        </section>
      </div>
    </div>
  );
}
