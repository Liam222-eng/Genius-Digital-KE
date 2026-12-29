const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const DEFAULT_TIMEOUT_MS = 8_000;

export function maskEmailAddress(email) {
  const raw = String(email || '').trim().toLowerCase();
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0 || atIdx === raw.length - 1) return '***';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function isResendConfigured(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const fromEmail = String(env.OTP_FROM_EMAIL || '').trim();
  return Boolean(apiKey && fromEmail);
}

/**
 * Sends a Genius Digital Admin Portal 6-digit OTP email via Resend HTTPS API.
 * Never logs the API key, raw recipient address, or OTP value.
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
  <body style="margin:0;padding:24px;background:#F4F7FA;font-family:Poppins,Arial,sans-serif;color:#091929;">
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
            <span style="font-family:'IBM Plex Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#091929;">${code}</span>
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

  return {
    isConfigured: () => configured,
    sendOtpEmail,
  };
}
