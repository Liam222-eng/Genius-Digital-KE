import React, { useState } from 'react';
import { CheckCircle2, Mail, MapPin, MessageCircle } from 'lucide-react';
import type { PageRoute, SiteSettings } from '../types/models';
import { buildMailtoUrl, buildWhatsAppUrl, makeReferenceId } from '../lib/format';
import { submitContactEnquiry } from '../lib/repository';
import { SocialLinksBar } from '../components/SocialLinksBar';

interface ContactPageProps {
  settings: SiteSettings;
  onNavigate: (route: PageRoute) => void;
}

export function ContactPage({ settings, onNavigate }: ContactPageProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (subject.trim().length < 2) {
      setErrorMsg('Please add a brief subject line.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg('Please enter at least 10 characters describing how we can help.');
      return;
    }
    if (!privacyAccepted) {
      setErrorMsg('Please confirm the privacy notice before sending your message.');
      return;
    }

    setSubmitting(true);
    try {
      const refId = makeReferenceId('ENQ');
      await submitContactEnquiry({
        referenceId: refId,
        fullName,
        email,
        phone,
        subject,
        message,
        privacyAccepted: true,
      });
      setSubmittedRef(refId);
      setFullName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
      setPrivacyAccepted(false);
    } catch {
      setErrorMsg(
        `We could not save your enquiry right now. Please reach us directly at ${settings.email} or WhatsApp ${settings.whatsappDisplay}.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-12 pb-6">
      <section className="gd-ambient-hero border-b border-[#16404A]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-medium text-[#00F6C5]">Contact</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#F4F7FA] max-w-2xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Let’s talk about <span className="gd-mint-text-glow">your project</span>
          </h1>
          <p className="text-base text-[#AABBC7] leading-relaxed max-w-2xl">
            Reach out directly on WhatsApp or email, or send a general enquiry using the form below. For itemised project pricing, use our Request a Quote page.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Direct Details */}
          <div className="lg:col-span-5 space-y-8">
            <div className="gd-ambient-cta border border-[#16404A] text-[#F4F7FA] rounded-2xl p-8 space-y-6">
              <h2 className="text-lg font-semibold text-[#F4F7FA]">Direct channels</h2>

              <div className="space-y-5 text-sm">
                <div className="flex items-start gap-3.5">
                  <MessageCircle className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#00F6C5]">WhatsApp</p>
                    <a
                      href={buildWhatsAppUrl(
                        settings.whatsappDigits,
                        'Hello Genius Digital, I would like to discuss a project.',
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[#F4F7FA] hover:text-[#00F6C5] transition-colors"
                    >
                      {settings.whatsappDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Mail className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#00F6C5]">Email</p>
                    <a
                      href={buildMailtoUrl(settings.email, 'Enquiry — Genius Digital', '')}
                      className="font-medium text-[#F4F7FA] hover:text-[#00F6C5] transition-colors break-all"
                    >
                      {settings.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <MapPin className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#00F6C5]">Location & Service Area</p>
                    <p className="font-medium text-[#F4F7FA]">{settings.location}</p>
                    <p className="text-xs text-[#AABBC7] mt-1">
                      Supporting clients locally in Nairobi and remotely across Kenya.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-5 border-t border-[#16404A] space-y-3">
                <p className="text-xs font-medium text-[#00F6C5]">Connect on social media</p>
                <SocialLinksBar settings={settings} showLabels />
              </div>

              <div className="pt-5 border-t border-[#16404A]">
                <button
                  type="button"
                  onClick={() => onNavigate('quote')}
                  className="w-full py-2.5 px-4 text-sm gd-btn-primary cursor-pointer"
                >
                  Go to Request a Quote
                </button>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="lg:col-span-7 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 sm:p-8">
            {submittedRef ? (
              <div className="space-y-5 py-4">
                <div className="flex items-center gap-3 text-[#F4F7FA]">
                  <CheckCircle2 className="w-6 h-6 text-[#00F6C5] shrink-0" aria-hidden="true" />
                  <h2 className="text-xl font-semibold">Enquiry received</h2>
                </div>
                <p className="text-sm text-[#AABBC7] leading-relaxed">
                  Thank you for contacting Genius Digital. Your message has been stored with reference{' '}
                  <strong className="font-mono text-[#00F6C5]">{submittedRef}</strong>. Our team will review it and follow up using your contact details.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <a
                    href={buildWhatsAppUrl(
                      settings.whatsappDigits,
                      `Hello Genius Digital, I just submitted enquiry ${submittedRef}.`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 text-sm gd-btn-primary"
                  >
                    Follow up on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => setSubmittedRef(null)}
                    className="px-4 py-2.5 text-sm gd-btn-secondary cursor-pointer"
                  >
                    Send another message
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <h2 className="text-xl font-semibold text-[#F4F7FA]">Send a message</h2>

                {errorMsg && (
                  <div
                    role="alert"
                    className="bg-red-950/60 border border-red-500/40 text-red-200 text-sm rounded-xl px-4 py-3"
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#AABBC7]">Full name *</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3.5 py-2.5 text-sm gd-input"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#AABBC7]">Email address *</span>
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm gd-input"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#AABBC7]">Phone / WhatsApp (optional)</span>
                    <input
                      type="tel"
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+254 7XX XXX XXX"
                      className="w-full px-3.5 py-2.5 text-sm gd-input"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#AABBC7]">Subject *</span>
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g., Website redesign enquiry"
                      className="w-full px-3.5 py-2.5 text-sm gd-input"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#AABBC7]">Message *</span>
                  <textarea
                    rows={5}
                    required
                    maxLength={2500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share a brief overview of your enquiry..."
                    className="w-full px-3.5 py-2.5 text-sm gd-input resize-y"
                  />
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={privacyAccepted}
                    onChange={(e) => setPrivacyAccepted(e.target.checked)}
                    className="mt-1 accent-[#00F6C5] w-4 h-4 rounded shrink-0"
                  />
                  <span className="text-xs text-[#AABBC7] leading-relaxed">
                    I agree that Genius Digital may store my contact details strictly to respond to this enquiry in line with the{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('privacy')}
                      className="text-[#00F6C5] underline underline-offset-2 cursor-pointer"
                    >
                      Privacy & Data Notice
                    </button>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-3 text-sm gd-btn-primary disabled:opacity-55 cursor-pointer"
                >
                  {submitting ? 'Sending...' : 'Send Enquiry'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
