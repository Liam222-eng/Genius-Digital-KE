import React from 'react';
import type { SiteSettings } from '../types/models';
import { buildMailtoUrl, buildWhatsAppUrl, resolvePublicContactEmails } from '../lib/format';

interface PrivacyPageProps {
  settings: SiteSettings;
}

export function PrivacyPage({ settings }: PrivacyPageProps) {
  const { primary: primaryEmail, additional: additionalEmail } = resolvePublicContactEmails(
    settings.email,
  );
  return (
    <div className="pb-16">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="gd-liquid-sheen-layer" aria-hidden="true" />
        <div className="relative z-10 max-w-3xl mx-auto px-5 sm:px-8 py-14 space-y-3">
          <p className="gd-eyebrow">Privacy &amp; Data Notice</p>
          <h1 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.03em] leading-[1.08] text-[#091929]">
            How we handle visitor and <span className="gd-mint-text-glow">enquiry data</span>
          </h1>
          <p className="text-sm text-[#475569]">
            Last updated: 23 December 2026 · Owner-reviewed prior to public launch.
          </p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-5 sm:px-8 pt-10">
        <div className="gd-glass-card rounded-2xl p-6 sm:p-10 space-y-8 text-sm text-[#CBD5E1] leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-white">1. What we collect</h2>
            <p>
              When you submit a quotation request, contact enquiry, or voluntarily share your details with the website assistant for follow-up, we collect only the information you provide: your name, optional organisation name, email address, phone/WhatsApp number, and project message. We never request passwords, payment card details, or M-Pesa PINs through this website.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-white">2. Why we collect it</h2>
            <p>
              Your details are used strictly to review your request, prepare requested KES quotations, follow up on questions you chose to escalate, and maintain an internal audit trail of quote status updates.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-white">3. Storage &amp; access control</h2>
            <p>
              Submitted enquiries, quotation records, and voluntary chatbot follow-ups are stored in a protected cloud database accessible only to authenticated, authorised {settings.businessName} administrators. Public visitors cannot view or query other customers’ submissions.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-white">4. Retention period</h2>
            <p>
              Working retention target is <strong className="text-white tabular-nums">{settings.privacyRetentionDays} days</strong> from the last update on an enquiry or quotation record, unless a longer period is agreed for an active project or required under applicable Kenyan law.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-white">5. Your rights (access, correction, deletion)</h2>
            <p>
              To request access to, correction of, or deletion of personal data you have submitted to {settings.businessName}, please email{' '}
              <a
                href={buildMailtoUrl(primaryEmail, 'Privacy & Data Request — Genius Digital', '')}
                className="text-[#00F6C5] hover:text-white font-medium underline underline-offset-2 break-all"
              >
                {primaryEmail}
              </a>
              {additionalEmail && additionalEmail.toLowerCase() !== primaryEmail.toLowerCase() && (
                <>
                  {' '}
                  or{' '}
                  <a
                    href={buildMailtoUrl(additionalEmail, 'Privacy & Data Request — Genius Digital', '')}
                    className="text-[#00F6C5] hover:text-white font-medium underline underline-offset-2 break-all"
                  >
                    {additionalEmail}
                  </a>
                </>
              )}{' '}
              or message us on WhatsApp at{' '}
              <a
                href={buildWhatsAppUrl(
                  settings.whatsappDigits,
                  'Hello Genius Digital, I have a privacy or data request.',
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#00F6C5] hover:text-white font-medium underline underline-offset-2 whitespace-nowrap"
              >
                {settings.whatsappDisplay}
              </a>. Include your reference ID (e.g., GD-... or ENQ-...) if available so we can locate your record promptly.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-white">6. Chatbot notices</h2>
            <p>
              Messages typed in the website assistant are used to answer your question against our approved business guide. They are processed statelessly by our server assistant and are only stored in our database if you explicitly submit your question/contact details for human follow-up.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
