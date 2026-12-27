import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, MessageSquare, Minus, Send, X } from 'lucide-react';
import type { FaqItem, PageRoute, ServiceItem, SiteSettings } from '../types/models';
import { buildWhatsAppUrl } from '../lib/format';
import { submitChatHandoff } from '../lib/repository';

interface ChatbotWidgetProps {
  settings: SiteSettings;
  services: ServiceItem[];
  faqs: FaqItem[];
  onNavigate: (route: PageRoute) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  suggestedRoute?: PageRoute | null;
  unresolved?: boolean;
  questionAsked?: string;
}

const QUICK_PROMPTS = [
  'What services do you offer?',
  'How do I request a quote?',
  'Are prices final or estimates?',
  'How can I contact Genius Digital?',
];

export function ChatbotWidget({ settings, services, faqs, onNavigate }: ChatbotWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hello! I’m the ${settings.businessName} assistant. Ask me about our approved services, quotation process, starting KES estimates, or how to reach our team in ${settings.location}.`,
    },
  ]);

  // Voluntary human handoff state
  const [handoffTarget, setHandoffTarget] = useState<{ question: string; botResponse: string } | null>(null);
  const [visitorName, setVisitorName] = useState('');
  const [visitorContact, setVisitorContact] = useState('');
  const [handoffConsent, setHandoffConsent] = useState(false);
  const [handoffStatus, setHandoffStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, handoffTarget]);

  const sendMessage = async (textOverride?: string) => {
    const raw = (textOverride ?? input).trim();
    if (!raw || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: raw,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);
    setHandoffStatus('idle');

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: raw,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          knowledge: {
            businessName: settings.businessName,
            location: settings.location,
            email: settings.email,
            whatsappDisplay: settings.whatsappDisplay,
            taxRatePct: settings.taxRatePct,
            services: services.map((s) => ({
              title: s.title,
              shortSummary: s.shortSummary,
              startingPriceKes: s.startingPriceKes,
              unitLabel: s.unitLabel,
            })),
            faqs: faqs.map((f) => ({ question: f.question, answer: f.answer })),
          },
        }),
      });

      const data = await res.json();
      const replyText =
        data?.reply ||
        `I couldn't reach our assistant right now. Please message us on WhatsApp (${settings.whatsappDisplay}) or email ${settings.email}.`;

      const routeMap: Record<string, PageRoute> = {
        quote: 'quote',
        services: 'services',
        portfolio: 'portfolio',
        contact: 'contact',
        pricing: 'pricing',
      };

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: replyText,
          suggestedRoute: data?.suggestedRoute ? routeMap[data.suggestedRoute] || null : null,
          unresolved: Boolean(data?.unresolved),
          questionAsked: raw,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: `The assistant is temporarily unavailable. You can reach us directly on WhatsApp (${settings.whatsappDisplay}) or email ${settings.email}.`,
          unresolved: true,
          questionAsked: raw,
          suggestedRoute: 'contact',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSaveHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoffTarget || !handoffConsent) return;
    setHandoffStatus('saving');
    try {
      await submitChatHandoff({
        kind: visitorContact.trim() ? 'handoff' : 'unresolved',
        visitorName: visitorName.trim() || undefined,
        visitorContact: visitorContact.trim() || undefined,
        question: handoffTarget.question,
        botResponse: handoffTarget.botResponse,
        consentGiven: true,
      });
      setHandoffStatus('saved');
      setVisitorName('');
      setVisitorContact('');
      setHandoffConsent(false);
    } catch {
      setHandoffStatus('error');
    }
  };

  if (!open) {
    return (
      <div className="fixed bottom-4 right-4 z-40 no-print">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2.5 px-4 py-3 text-sm font-semibold text-[#091929] bg-[#00BFA5] hover:bg-[#00F6C5] rounded-full shadow-lg shadow-[#091929]/20 transition-all cursor-pointer whitespace-nowrap"
          aria-label="Open Genius Digital assistant"
        >
          <MessageSquare className="w-4 h-4 text-[#091929]" aria-hidden="true" />
          <span>Ask Genius Digital</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[380px] max-h-[82vh] bg-white border border-[#DCE5EE] rounded-2xl shadow-2xl shadow-[#091929]/20 flex flex-col overflow-hidden no-print"
      role="dialog"
      aria-label="Genius Digital support assistant"
    >
      {/* Header */}
      <div className="gd-dark-surface bg-[#091929] border-b border-[#16404A] text-white px-4 py-3.5 flex items-center justify-between gap-3 shrink-0">
        <div>
          <p className="text-sm font-semibold text-white">Genius Digital Assistant</p>
          <p className="text-[11px] text-[#00F6C5]">Answers from approved business guide</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-8 h-8 rounded-lg hover:bg-[#16404A]/60 flex items-center justify-center text-[#AABBC7] hover:text-white cursor-pointer transition-colors"
            aria-label="Minimise assistant"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setHandoffTarget(null);
            }}
            className="w-8 h-8 rounded-lg hover:bg-[#16404A]/60 flex items-center justify-center text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer transition-colors"
            aria-label="Close assistant"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#F4F7FA]">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[#091929] text-white font-medium'
                  : 'bg-white border border-[#DCE5EE] text-[#091929] shadow-xs'
              }`}
            >
              {msg.text}
            </div>

            {msg.role === 'assistant' && (msg.suggestedRoute || msg.unresolved) && (
              <div className="flex flex-wrap items-center gap-3 mt-1.5">
                {msg.suggestedRoute && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(msg.suggestedRoute!);
                      setOpen(false);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#008975] hover:text-[#091929] cursor-pointer underline underline-offset-2"
                  >
                    Open {msg.suggestedRoute === 'quote' ? 'Request a Quote' : msg.suggestedRoute}
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
                {msg.unresolved && msg.questionAsked && (
                  <button
                    type="button"
                    onClick={() => {
                      setHandoffTarget({
                        question: msg.questionAsked || '',
                        botResponse: msg.text,
                      });
                      setHandoffStatus('idle');
                    }}
                    className="text-xs font-medium text-[#475569] hover:text-[#091929] cursor-pointer underline underline-offset-2"
                  >
                    Request human follow-up
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="text-xs text-[#475569] px-1">Checking approved information...</div>
        )}

        {/* Quick prompts on initial view */}
        {messages.length === 1 && !sending && (
          <div className="flex flex-wrap gap-1.5 pt-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                className="text-xs text-left px-3 py-1.5 bg-white border border-[#DCE5EE] text-[#091929] hover:border-[#00BFA5] hover:text-[#008975] rounded-lg transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Voluntary human handoff form */}
        {handoffTarget && (
          <div className="bg-white border border-[#00BFA5] rounded-xl p-3.5 space-y-2.5 mt-2 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-[#091929]">Leave details for follow-up</p>
              <button
                type="button"
                onClick={() => setHandoffTarget(null)}
                className="text-[#475569] hover:text-[#091929] cursor-pointer"
                aria-label="Cancel follow-up form"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {handoffStatus === 'saved' ? (
              <p className="text-xs text-[#008975] font-medium leading-relaxed">
                Saved for our team to review. You can also message us directly on WhatsApp below.
              </p>
            ) : (
              <form onSubmit={handleSaveHandoff} className="space-y-2">
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Optional. Only submit if you want our team to follow up. Never share passwords or payment PINs.
                </p>
                <input
                  type="text"
                  maxLength={120}
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder="Your name (optional)"
                  className="w-full px-2.5 py-1.5 text-xs gd-input"
                />
                <input
                  type="text"
                  maxLength={160}
                  value={visitorContact}
                  onChange={(e) => setVisitorContact(e.target.value)}
                  placeholder="Email or WhatsApp number (optional)"
                  className="w-full px-2.5 py-1.5 text-xs gd-input"
                />
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={handoffConsent}
                    onChange={(e) => setHandoffConsent(e.target.checked)}
                    className="mt-0.5 accent-[#00BFA5] shrink-0"
                  />
                  <span className="text-[11px] text-[#475569]">
                    I consent to saving this question for follow-up.
                  </span>
                </label>
                {handoffStatus === 'error' && (
                  <p className="text-[11px] text-red-600">Could not save right now. Try WhatsApp instead.</p>
                )}
                <button
                  type="submit"
                  disabled={!handoffConsent || handoffStatus === 'saving'}
                  className="w-full py-1.5 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer"
                >
                  {handoffStatus === 'saving' ? 'Saving...' : 'Send to Team'}
                </button>
              </form>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Footer input & WhatsApp handoff */}
      <div className="border-t border-[#DCE5EE] bg-white p-3 space-y-2 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            maxLength={500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about services, quotes, or contact..."
            aria-label="Message Genius Digital assistant"
            className="flex-1 px-3 py-2 text-sm gd-input"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="w-9 h-9 rounded-lg bg-[#00BFA5] hover:bg-[#00F6C5] disabled:opacity-45 text-[#091929] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        <div className="flex items-center justify-between text-[11px] text-[#475569] px-0.5">
          <span>No passwords or payment PINs.</span>
          <a
            href={buildWhatsAppUrl(
              settings.whatsappDigits,
              'Hello Genius Digital, I would like to speak with someone from your team.',
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#008975] hover:text-[#091929] underline underline-offset-2"
          >
            Chat on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
