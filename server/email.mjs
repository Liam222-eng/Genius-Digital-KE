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

export const DEFAULT_BUSINESS_NOTIFICATION_RECIPIENTS = [
  'info@geniusdigital.co.ke',
  'geniusdigitalcreatives@gmail.com',
];

export function resolveNotificationRecipients(primaryEmail, extraEmails = []) {
  const candidates = [];
  if (Array.isArray(primaryEmail)) {
    candidates.push(...primaryEmail);
  } else if (primaryEmail) {
    candidates.push(primaryEmail);
  }
  if (Array.isArray(extraEmails)) {
    candidates.push(...extraEmails);
  } else if (extraEmails) {
    candidates.push(extraEmails);
  }

  const seen = new Set();
  const resolved = [];
  for (const raw of candidates) {
    const addr = extractEmailAddress(raw).toLowerCase();
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    resolved.push(addr);
  }
  return resolved;
}

function logEmailFailure(context, recipients, meta = {}) {
  const maskedList = (Array.isArray(recipients) ? recipients : [recipients])
    .filter(Boolean)
    .map((r) => maskEmailAddress(r));
  const safeStatus = typeof meta.status === 'number' ? meta.status : undefined;
  const safeCode = typeof meta.code === 'string' ? stripHeaderBreaks(meta.code, 64) : 'delivery-failed';
  const safeReason = typeof meta.reason === 'string' ? stripHeaderBreaks(meta.reason, 120) : undefined;
  console.error(
    JSON.stringify({
      event: 'email_delivery_failure',
      context: stripHeaderBreaks(context, 48),
      code: safeCode,
      ...(safeStatus !== undefined ? { status: safeStatus } : {}),
      ...(safeReason ? { reason: safeReason } : {}),
      recipientCount: maskedList.length,
      recipients: maskedList,
      at: new Date().toISOString(),
    }),
  );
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
  quote_click: {
    badge: 'Quote Button Clicked',
    title: 'Visitor Clicked Request a Quote',
  },
  whatsapp_click: {
    badge: 'WhatsApp Button Clicked',
    title: 'Visitor Clicked WhatsApp Contact',
  },
};

/**
 * Sends Genius Digital transactional emails (Admin OTP, submission notifications,
 * interaction alerts, and daily visitor summary reports) via the Resend HTTPS API.
 * Never logs API keys, raw recipient addresses, message bodies, or OTP values.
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
        logEmailFailure('otp', recipient, { status: res.status, code: 'email-delivery-failed' });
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
    } catch (err) {
      logEmailFailure('otp', recipient, {
        code: err?.name === 'AbortError' ? 'timeout' : 'network-error',
      });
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

    const recipients = resolveNotificationRecipients(to);
    if (recipients.length === 0) {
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
      to: recipients,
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
        logEmailFailure(`notification:${type || 'enquiry'}`, recipients, {
          status: res.status,
          code: 'email-delivery-failed',
        });
        return {
          ok: false,
          code: 'email-delivery-failed',
          status: res.status,
          recipientCount: recipients.length,
          error: 'Could not deliver the notification email right now.',
        };
      }

      const data = await res.json().catch(() => ({}));
      return {
        ok: true,
        id: typeof data?.id === 'string' ? data.id : undefined,
        recipientCount: recipients.length,
        recipientsMasked: recipients.map((r) => maskEmailAddress(r)),
      };
    } catch (err) {
      logEmailFailure(`notification:${type || 'enquiry'}`, recipients, {
        code: err?.name === 'AbortError' ? 'timeout' : 'network-error',
      });
      return {
        ok: false,
        code: 'email-delivery-failed',
        recipientCount: recipients.length,
        error: 'Could not reach the email delivery service.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendDailyVisitorReportEmail({
    to,
    senderName = 'Genius Digital',
    summary,
    portalUrl = 'https://www.geniusdigital.co.ke/admin/analytics',
  }) {
    if (!configured) {
      return {
        ok: false,
        code: 'email-not-configured',
        error: 'Email delivery service is not configured.',
      };
    }

    const recipients = resolveNotificationRecipients(to);
    if (recipients.length === 0) {
      return {
        ok: false,
        code: 'invalid-recipient',
        error: 'At least one valid recipient email address is required.',
      };
    }

    const dateKey = stripHeaderBreaks(summary?.dateKey || new Date().toISOString().slice(0, 10), 20);
    const totalVisits = Number(summary?.totalVisits || 0);
    const uniqueVisitors = Number(summary?.uniqueVisitors || 0);
    const uniqueSessions = Number(summary?.uniqueSessions || 0);
    const newVisitors = Number(summary?.newVisitors || 0);
    const returningVisitors = Number(summary?.returningVisitors || 0);
    const serviceViews = Number(summary?.serviceViews || 0);
    const quoteClicks = Number(summary?.buttonClicks?.quoteClick || 0);
    const whatsappClicks = Number(summary?.buttonClicks?.whatsappClick || 0);
    const totalButtonClicks = Number(summary?.buttonClicks?.total ?? quoteClicks + whatsappClicks);
    const enquiriesCount = Number(summary?.conversions?.enquiries || 0);
    const quotesCount = Number(summary?.conversions?.quotes || 0);
    const cyberCount = Number(summary?.conversions?.cyberRequests || 0);

    const topPages = Array.isArray(summary?.topPages) ? summary.topPages.slice(0, 10) : [];
    const trafficSources = Array.isArray(summary?.trafficSources) ? summary.trafficSources.slice(0, 8) : [];
    const deviceCategories = Array.isArray(summary?.deviceCategories) ? summary.deviceCategories.slice(0, 6) : [];
    const browserCategories = Array.isArray(summary?.browserCategories) ? summary.browserCategories.slice(0, 8) : [];

    const safeFrom = senderName ? formatFromHeader(fromEmail, senderName) : fromEmail;
    const safePortalUrl = isSafeHttpUrl(portalUrl)
      ? portalUrl
      : 'https://www.geniusdigital.co.ke/admin/analytics';
    const subject = stripHeaderBreaks(
      `[Daily Visitor Report] ${dateKey} — ${totalVisits} visit${totalVisits === 1 ? '' : 's'} · Genius Digital`,
      160,
    );

    const formatListText = (items, emptyLabel) => {
      if (!items.length) return `  - ${emptyLabel}`;
      return items.map((item) => `  - ${item.label}: ${item.count}`).join('\n');
    };

    const textBody = [
      `Genius Digital — Daily Website Visitor Report (${dateKey} UTC)`,
      '',
      'Summary:',
      `  Total Visits (Page Views): ${totalVisits}`,
      `  Unique Visitors: ${uniqueVisitors}`,
      `  Sessions: ${uniqueSessions}`,
      `  New Visitors: ${newVisitors}`,
      `  Returning Visitors: ${returningVisitors}`,
      `  Service Detail Views: ${serviceViews}`,
      '',
      'Important Button Interactions:',
      `  Request a Quote Clicks: ${quoteClicks}`,
      `  WhatsApp Contact Clicks: ${whatsappClicks}`,
      `  Total Tracked Clicks: ${totalButtonClicks}`,
      ...(summary?.conversions
        ? [
            '',
            'Recorded Submissions (Day):',
            `  Contact Enquiries: ${enquiriesCount}`,
            `  Quotation Requests: ${quotesCount}`,
            `  Cyber Services Requests: ${cyberCount}`,
          ]
        : []),
      '',
      'Most Visited Pages:',
      formatListText(topPages, 'No page visits recorded'),
      '',
      'Traffic Sources:',
      formatListText(trafficSources, 'No source data recorded'),
      '',
      'Device Categories:',
      formatListText(deviceCategories, 'No device data recorded'),
      '',
      'Browser Categories:',
      formatListText(browserCategories, 'No browser data recorded'),
      '',
      `Open Analytics Dashboard: ${safePortalUrl}`,
    ].join('\n');

    const renderBreakdownRows = (items, emptyLabel) => {
      if (!items.length) {
        return `<tr><td colspan="2" style="padding:8px 12px;font-size:12px;color:#64748B;">${escapeHtml(emptyLabel)}</td></tr>`;
      }
      return items
        .map(
          (item) => `
          <tr>
            <td style="padding:7px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;color:#091929;">${escapeHtml(item.label)}</td>
            <td style="padding:7px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:600;color:#008975;text-align:right;">${escapeHtml(item.count)}</td>
          </tr>`,
        )
        .join('');
    };

    const conversionBlockHtml = summary?.conversions
      ? `
        <h2 style="margin:22px 0 8px;font-size:13px;font-weight:700;color:#091929;">Submitted Requests (${escapeHtml(dateKey)})</h2>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;border-collapse:collapse;">
          ${renderBreakdownRows(
            [
              { label: 'Contact Enquiries', count: enquiriesCount },
              { label: 'Quotation Requests', count: quotesCount },
              { label: 'Cyber Services Requests', count: cyberCount },
            ],
            'No submissions recorded',
          )}
        </table>`
      : '';

    const htmlBody = `
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F4F7FA;font-family:'DM Sans',Outfit,Arial,sans-serif;color:#091929;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE5EE;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#091929;padding:20px 28px;border-bottom:3px solid #00F6C5;">
          <span style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:0.2px;">Genius Digital</span>
          <span style="display:block;color:#00F6C5;font-size:11px;margin-top:2px;">Daily Website Visitor Summary · ${escapeHtml(dateKey)} UTC</span>
        </td>
      </tr>
      <tr>
        <td style="padding:26px 28px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;border-collapse:separate;border-spacing:8px 0;">
            <tr>
              <td style="background:#F4F7FA;border:1px solid #DCE5EE;border-radius:10px;padding:12px;text-align:center;width:25%;">
                <div style="font-size:11px;color:#475569;">Total Visits</div>
                <div style="font-size:22px;font-weight:700;color:#091929;margin-top:4px;">${totalVisits}</div>
              </td>
              <td style="background:#F4F7FA;border:1px solid #DCE5EE;border-radius:10px;padding:12px;text-align:center;width:25%;">
                <div style="font-size:11px;color:#475569;">Unique Visitors</div>
                <div style="font-size:22px;font-weight:700;color:#008975;margin-top:4px;">${uniqueVisitors}</div>
              </td>
              <td style="background:#F4F7FA;border:1px solid #DCE5EE;border-radius:10px;padding:12px;text-align:center;width:25%;">
                <div style="font-size:11px;color:#475569;">New / Returning</div>
                <div style="font-size:16px;font-weight:700;color:#091929;margin-top:7px;">${newVisitors} / ${returningVisitors}</div>
              </td>
              <td style="background:#F4F7FA;border:1px solid #DCE5EE;border-radius:10px;padding:12px;text-align:center;width:25%;">
                <div style="font-size:11px;color:#475569;">Button Clicks</div>
                <div style="font-size:22px;font-weight:700;color:#008975;margin-top:4px;">${totalButtonClicks}</div>
              </td>
            </tr>
          </table>

          <h2 style="margin:18px 0 8px;font-size:13px;font-weight:700;color:#091929;">Important Button Interactions</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;border-collapse:collapse;">
            ${renderBreakdownRows(
              [
                { label: 'Request a Quote Button Clicks', count: quoteClicks },
                { label: 'WhatsApp Contact Button Clicks', count: whatsappClicks },
                { label: 'Service Detail Views', count: serviceViews },
              ],
              'No interactions recorded',
            )}
          </table>

          ${conversionBlockHtml}

          <h2 style="margin:22px 0 8px;font-size:13px;font-weight:700;color:#091929;">Most Visited Pages</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;border-collapse:collapse;">
            ${renderBreakdownRows(topPages, 'No page views recorded on this date.')}
          </table>

          <h2 style="margin:22px 0 8px;font-size:13px;font-weight:700;color:#091929;">Traffic Sources</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;border-collapse:collapse;">
            ${renderBreakdownRows(trafficSources, 'No traffic source data recorded.')}
          </table>

          <h2 style="margin:22px 0 8px;font-size:13px;font-weight:700;color:#091929;">Device Categories</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;border-collapse:collapse;">
            ${renderBreakdownRows(deviceCategories, 'No device data recorded.')}
          </table>

          <h2 style="margin:22px 0 8px;font-size:13px;font-weight:700;color:#091929;">Browser Categories</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:10px;border-collapse:collapse;">
            ${renderBreakdownRows(browserCategories, 'No browser data recorded.')}
          </table>

          <div style="margin-top:24px;">
            <a href="${escapeHtml(safePortalUrl)}" style="display:inline-block;background:#091929;color:#00F6C5;text-decoration:none;font-size:13px;font-weight:600;padding:11px 20px;border-radius:8px;">Open Website Activity Dashboard</a>
          </div>
          <p style="margin:18px 0 0;font-size:11px;line-height:1.5;color:#64748B;">
            Generated automatically from privacy-conscious, bot-filtered website analytics for Genius Digital. No passwords, raw IP addresses, or unnecessary personal data are collected.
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
          from: safeFrom,
          to: recipients,
          subject,
          text: textBody,
          html: htmlBody,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        logEmailFailure('daily_visitor_report', recipients, {
          status: res.status,
          code: 'email-delivery-failed',
        });
        return {
          ok: false,
          code: 'email-delivery-failed',
          status: res.status,
          recipientCount: recipients.length,
          error: 'Could not deliver the daily visitor report email right now.',
        };
      }

      const data = await res.json().catch(() => ({}));
      return {
        ok: true,
        id: typeof data?.id === 'string' ? data.id : undefined,
        recipientCount: recipients.length,
        recipientsMasked: recipients.map((r) => maskEmailAddress(r)),
      };
    } catch (err) {
      logEmailFailure('daily_visitor_report', recipients, {
        code: err?.name === 'AbortError' ? 'timeout' : 'network-error',
      });
      return {
        ok: false,
        code: 'email-delivery-failed',
        recipientCount: recipients.length,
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
    sendDailyVisitorReportEmail,
  };
}
