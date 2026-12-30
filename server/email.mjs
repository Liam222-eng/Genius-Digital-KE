const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const DEFAULT_TIMEOUT_MS = 8_000;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function maskEmailAddress(email) {
  const raw = String(email || '').trim().toLowerCase();
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0 || atIdx === raw.length - 1) return '***';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function isValidEmailAddress(email) {
  const raw = String(email || '').trim();
  return raw.length >= 5 && raw.length <= 160 && EMAIL_RE.test(raw);
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(val, maxLen = 180) {
  return String(val ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function extractEmailAddress(raw) {
  const trimmed = stripHeaderBreaks(raw, 220);
  const angleMatch = trimmed.match(/<([^<>]+)>/);
  const candidate = angleMatch ? angleMatch[1].trim() : trimmed;
  return isValidEmailAddress(candidate) ? candidate : '';
}

function formatFromHeader(rawFrom, displayName) {
  const addr = extractEmailAddress(rawFrom);
  if (!addr) return stripHeaderBreaks(rawFrom, 220);
  const cleanName = stripHeaderBreaks(displayName, 80).replace(/["<>\\]/g, '').trim();
  return cleanName ? `${cleanName} <${addr}>` : addr;
}

function isSafeHttpUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isResendConfigured(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const fromEmail = String(env.OTP_FROM_EMAIL || '').trim();
  return Boolean(apiKey && fromEmail);
}

const SUBMISSION_META = {
  enquiry: {
    badge: 'New Website Enquiry',
    title: 'Contact Enquiry Received',
  },
  quote: {
    badge: 'New Quotation Request',
    title: 'Quotation Request Received',
  },
  cyber: {
    badge: 'Online Cyber Request',
    title: 'Online Cyber & Government Service Request',
  },
  cyber_service: {
    badge: 'Cybersecurity Consultation',
    title: 'Cybersecurity Service Request Received',
  },
};

/**
 * Sends Genius Digital transactional emails (Admin OTP & submission notifications)
 * via the Resend HTTPS API. Never logs API keys, raw recipient addresses, or OTP values.
 */
export function createResendMailer(config = {}) {
  const apiKey = String(config.apiKey ?? process.env.RESEND_API_KEY ?? '').trim();
  const fromEmail = String(config.fromEmail ?? process.env.OTP_FROM_EMAIL ?? '').trim();
  const fetchFn = typeof config.fetchFn === 'function' ? config.fetchFn : fetch;
  const configured = Boolean(apiKey && fromEmail);

  async function sendOtpEmail({ to, code, expiresMinutes = 5 }) {
    if (!configured) {
      return {
        ok: false,
        code: 'email-not-configured',
        error: 'Email delivery service is not configured.',
      };
    }

    const recipient = String(to || '').trim();
    if (!recipient || !recipient.includes('@')) {
      return {
        ok: false,
        code: 'invalid-recipient',
        error: 'A verified email destination is required.',
      };
    }

    const textBody = [
      'Genius Digital — Admin Portal Verification Code',
      '',
      `Your one-time verification code is: ${code}`,
      '',
      `This code expires in ${expiresMinutes} minutes and can only be used once.`,
      'Do not share this code with anyone. If you did not attempt to sign in, you can ignore this email and review your Google account security.',
    ].join('\n');

    const htmlBody = `
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F4F7FA;font-family:'DM Sans',Outfit,Arial,sans-serif;color:#091929;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE5EE;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#091929;padding:20px 28px;border-bottom:3px solid #00F6C5;">
          <span style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:0.2px;">Genius Digital</span>
          <span style="display:block;color:#00F6C5;font-size:11px;margin-top:2px;">Admin Portal Security</span>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 10px;font-size:20px;color:#091929;">Verification Code</h1>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.55;color:#334155;">
            Enter the six-digit one-time code below to finish signing in to the Genius Digital Admin Portal.
          </p>
          <div style="background:#F4F7FA;border:1px solid #16404A;border-radius:12px;padding:18px;text-align:center;margin-bottom:20px;">
            <span style="font-family:'JetBrains Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#091929;">${code}</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#475569;">
            This code expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.
          </p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">
            Never share this code with anyone. If you did not try to sign in, ignore this message and check your Google account security.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipient],
          subject: 'Your Genius Digital Admin Verification Code',
          text: textBody,
          html: htmlBody,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        return {
          ok: false,
          code: 'email-delivery-failed',
          error: 'Could not deliver the verification email right now. Please try again shortly.',
        };
      }

      const data = await res.json().catch(() => ({}));
      return {
        ok: true,
        id: typeof data?.id === 'string' ? data.id : undefined,
      };
    } catch {
      return {
        ok: false,
        code: 'email-delivery-failed',
        error: 'Could not reach the email delivery service. Please try again shortly.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendNotificationEmail({
    to,
    replyTo,
    senderName,
    type,
    referenceId,
    rows = [],
    message = '',
    portalUrl = 'https://www.geniusdigital.co.ke/admin',
  }) {
    if (!configured) {
      return {
        ok: false,
        code: 'email-not-configured',
        error: 'Email delivery service is not configured.',
      };
    }

    const recipient = extractEmailAddress(to);
    if (!recipient) {
      return {
        ok: false,
        code: 'invalid-recipient',
        error: 'A valid notification email address is required.',
      };
    }

    const meta = SUBMISSION_META[type] || SUBMISSION_META.enquiry;
    const safeRef = stripHeaderBreaks(referenceId, 64);
    const subject = stripHeaderBreaks(
      `[${meta.badge}] ${safeRef} — Genius Digital`,
      160,
    );
    const safeFrom = senderName ? formatFromHeader(fromEmail, senderName) : fromEmail;
    const safeReplyTo = extractEmailAddress(replyTo);

    const cleanRows = (Array.isArray(rows) ? rows : [])
      .filter((r) => r && r.label && r.value !== undefined && String(r.value).trim() !== '')
      .slice(0, 14)
      .map((r) => ({
        label: stripHeaderBreaks(r.label, 60),
        value: String(r.value).trim().slice(0, 500),
        isUrl: Boolean(r.isUrl && isSafeHttpUrl(r.value)),
      }));

    const cleanMessage = String(message || '').trim().slice(0, 3000);
    const safePortalUrl = isSafeHttpUrl(portalUrl)
      ? portalUrl
      : 'https://www.geniusdigital.co.ke/admin';

    const textLines = [
      `Genius Digital — ${meta.title}`,
      `Reference: ${safeRef}`,
      '',
      ...cleanRows.map((r) => `${r.label}: ${r.value}`),
    ];
    if (cleanMessage) {
      textLines.push('', 'Details:', cleanMessage);
    }
    textLines.push('', `Review in Admin Portal: ${safePortalUrl}`);
    const textBody = textLines.join('\n');

    const rowsHtml = cleanRows
      .map((r) => {
        const valueHtml = r.isUrl
          ? `<a href="${escapeHtml(r.value)}" style="color:#008975;text-decoration:underline;word-break:break-all;">${escapeHtml(r.value)}</a>`
          : escapeHtml(r.value);
        return `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:600;color:#475569;width:36%;vertical-align:top;">${escapeHtml(r.label)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#091929;vertical-align:top;word-break:break-word;">${valueHtml}</td>
          </tr>`;
      })
      .join('');

    const messageHtml = cleanMessage
      ? `
        <div style="margin-top:20px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;color:#475569;">Message / Request Details</p>
          <div style="background:#F4F7FA;border:1px solid #DCE5EE;border-radius:10px;padding:14px 16px;font-size:13px;line-height:1.6;color:#1E293B;white-space:pre-wrap;word-break:break-word;">${escapeHtml(cleanMessage)}</div>
        </div>`
      : '';

    const htmlBody = `
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F4F7FA;font-family:'DM Sans',Outfit,Arial,sans-serif;color:#091929;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE5EE;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#091929;padding:20px 28px;border-bottom:3px solid #00F6C5;">
          <span style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:0.2px;">Genius Digital</span>
          <span style="display:block;color:#00F6C5;font-size:11px;margin-top:2px;">${escapeHtml(meta.badge)}</span>
        </td>
      </tr>
      <tr>
        <td style="padding:26px 28px;">
          <h1 style="margin:0 0 6px;font-size:19px;color:#091929;">${escapeHtml(meta.title)}</h1>
          <p style="margin:0 0 18px;font-size:12px;color:#475569;">
            Reference ID: <strong style="font-family:'JetBrains Mono',Menlo,monospace;color:#091929;">${escapeHtml(safeRef)}</strong>
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;border-collapse:collapse;">
            ${rowsHtml}
          </table>
          ${messageHtml}
          <div style="margin-top:24px;">
            <a href="${escapeHtml(safePortalUrl)}" style="display:inline-block;background:#091929;color:#00F6C5;text-decoration:none;font-size:13px;font-weight:600;padding:11px 20px;border-radius:8px;">Open Admin Portal</a>
          </div>
          <p style="margin:18px 0 0;font-size:11px;line-height:1.5;color:#64748B;">
            This alert was generated automatically from your website submission form. ${safeReplyTo ? 'Reply directly to this email to respond to the visitor.' : ''}
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

    const payload = {
      from: safeFrom,
      to: [recipient],
      subject,
      text: textBody,
      html: htmlBody,
    };
    if (safeReplyTo) {
      payload.reply_to = safeReplyTo;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        return {
          ok: false,
          code: 'email-delivery-failed',
          error: 'Could not deliver the notification email right now.',
        };
      }

      const data = await res.json().catch(() => ({}));
      return {
        ok: true,
        id: typeof data?.id === 'string' ? data.id : undefined,
      };
    } catch {
      return {
        ok: false,
        code: 'email-delivery-failed',
        error: 'Could not reach the email delivery service.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    isConfigured: () => configured,
    sendOtpEmail,
    sendNotificationEmail,
  };
}
