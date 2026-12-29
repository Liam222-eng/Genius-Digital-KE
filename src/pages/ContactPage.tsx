import React, { useState } from 'react';
import { CheckCircle2, Clock, Download, ExternalLink, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { PageRoute, SiteSettings, WebsiteInfoContentRecord } from '../types/models';
import { buildMailtoUrl, buildTelUrl, buildWhatsAppUrl, isValidSafeUrl, makeReferenceId } from '../lib/format';
import { submitContactEnquiry } from '../lib/repository';
import { filterPublicCompanyDocuments } from '../lib/websiteInfoUtils';
import { SocialLinksBar } from '../components/SocialLinksBar';

interface ContactPageProps {
  settings: SiteSettings;
  websiteInfo?: WebsiteInfoContentRecord | null;
  onNavigate: (route: PageRoute) => void;
}

export function ContactPage({ settings, websiteInfo, onNavigate }: ContactPageProps) {
  const publicDocs =
    websiteInfo?.status === 'published' ? filterPublicCompanyDocuments(websiteInfo.documents) : [];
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
    <div className="pb-16">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="gd-liquid-sheen-layer" aria-hidden="true" />
        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-semibold text-[#008975]">Contact</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#091929] max-w-2xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Let’s talk about <span className="gd-mint-text-glow">your project</span>
          </h1>
          <p className="text-base text-[#334155] leading-relaxed max-w-2xl">
            {settings.contactPageIntro?.trim() ||
              'Reach out directly on WhatsApp or email, or send a general enquiry using the form below. For itemised project pricing, use our Request a Quote page.'}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Direct Details */}
          <div className="lg:col-span-5 space-y-8">
            <div className="gd-dark-surface gd-ambient-cta text-white rounded-2xl p-8 space-y-6">
              <h2 className="text-lg font-semibold text-white">Direct channels</h2>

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

                {(settings.phoneDisplay?.trim() || settings.whatsappDisplay?.trim()) && (() => {
                  const displayPhone = settings.phoneDisplay?.trim() || settings.whatsappDisplay?.trim() || '';
                  const telUrl = buildTelUrl(displayPhone);
                  return (
                    <div className="flex items-start gap-3.5">
                      <Phone className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-xs text-[#00F6C5]">Phone</p>
                        {telUrl ? (
                          <a
                            href={telUrl}
                            className="font-medium text-[#F4F7FA] hover:text-[#00F6C5] transition-colors whitespace-nowrap"
                          >
                            {displayPhone}
                          </a>
                        ) : (
                          <p className="font-medium text-[#F4F7FA] whitespace-nowrap">{displayPhone}</p>
                        )}
                        {settings.altPhoneDisplay && (
                          <p className="text-xs text-[#AABBC7] mt-1">
                            Alt:{' '}
                            {buildTelUrl(settings.altPhoneDisplay) ? (
                              <a
                                href={buildTelUrl(settings.altPhoneDisplay)}
                                className="hover:text-[#00F6C5] transition-colors whitespace-nowrap"
                              >
                                {settings.altPhoneDisplay}
                              </a>
                            ) : (
                              settings.altPhoneDisplay
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-start gap-3.5">
                  <MapPin className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#00F6C5]">Location &amp; Service Area</p>
                    {settings.physicalAddress && (
                      <p className="font-medium text-[#F4F7FA]">{settings.physicalAddress}</p>
                    )}
                    <p className={settings.physicalAddress ? 'text-xs text-[#AABBC7] mt-0.5' : 'font-medium text-[#F4F7FA]'}>
                      {settings.location}
                    </p>
                    <p className="text-xs text-[#AABBC7] mt-1">
                      Supporting clients locally in Nairobi and remotely across Kenya.
                    </p>
                    {settings.googleMapsUrl &&
                      /^https?:\/\//i.test(settings.googleMapsUrl) &&
                      isValidSafeUrl(settings.googleMapsUrl) && (
                        <a
                          href={settings.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00F6C5] hover:text-[#00BFA5] mt-2 transition-colors"
                        >
                          Open in Google Maps
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                  </div>
                </div>

                {settings.workingHours && (
                  <div className="flex items-start gap-3.5">
                    <Clock className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="text-xs text-[#00F6C5]">Working Hours</p>
                      <p className="font-medium text-[#F4F7FA]">{settings.workingHours}</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-5 border-t border-[#16404A] space-y-3">
                <p className="text-xs font-medium text-[#00F6C5]">Connect on social media</p>
                <SocialLinksBar settings={settings} showLabels />
              </div>

              {publicDocs.length > 0 && (
                <div className="pt-5 border-t border-[#16404A] space-y-2.5">
                  <p className="text-xs font-medium text-[#00F6C5]">Company Documents</p>
                  <div className="space-y-2">
                    {publicDocs.slice(0, 3).map((d) => (
                      <a
                        key={d.id}
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 text-xs text-[#F4F7FA] hover:text-[#00F6C5] transition-colors"
                      >
                        <span className="truncate">{d.title}</span>
                        <Download className="w-3.5 h-3.5 shrink-0 text-[#00F6C5]" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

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
          <div className="lg:col-span-7 gd-dark-surface gd-glass-card rounded-2xl p-6 sm:p-8">
            {submittedRef ? (
              <div className="space-y-5 py-4">
                <div className="flex items-center gap-3 text-white">
                  <CheckCircle2 className="w-6 h-6 text-[#00F6C5] shrink-0" aria-hidden="true" />
                  <h2 className="text-xl font-semibold">Enquiry received</h2>
                </div>
                <p className="text-sm text-[#CBD5E1] leading-relaxed">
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
                <h2 className="text-xl font-semibold text-white">Send a message</h2>

                {errorMsg && (
                  <div
                    role="alert"
                    className="bg-red-500/14 border border-red-400/40 text-red-100 text-sm rounded-xl px-4 py-3"
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#CBD5E1]">Full name *</span>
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
                    <span className="text-xs font-medium text-[#CBD5E1]">Email address *</span>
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
                    <span className="text-xs font-medium text-[#CBD5E1]">Phone / WhatsApp (optional)</span>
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
                    <span className="text-xs font-medium text-[#CBD5E1]">Subject *</span>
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
                  <span className="text-xs font-medium text-[#CBD5E1]">Message *</span>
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
                      className="text-[#00F6C5] font-medium underline underline-offset-2 cursor-pointer"
                    >
                      Privacy &amp; Data Notice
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
