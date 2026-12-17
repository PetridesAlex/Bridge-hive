import 'server-only';

export const LOGIN_VERIFICATION_SUBJECT = 'Confirm your Bridge Hive sign-in';

export type LoginVerificationEmailInput = {
  origin: string;
  confirmUrl: string;
  code: string;
  portalLabel: string;
  requestedAt: Date;
  accountEmail: string;
  recipientName?: string | null;
  /** e.g. "Chrome on macOS" */
  device?: string | null;
  /** e.g. "Nicosia, Cyprus" */
  location?: string | null;
};

export function formatLoginCode(code: string): string {
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  return code;
}

/** Hosted copy so images load in every inbox, including mail sent from local or preview builds. */
const LOGO_URL = 'https://bridgehive.app/brand/bridge-hive-logo-v2-180.png';

/** First name suitable for a greeting; null for placeholders like "TEST09" or emails. */
export function greetingFirstName(raw: string | null | undefined): string | null {
  const first = raw?.trim().split(/\s+/)[0];
  if (!first || first.length < 2 || !/^\p{L}[\p{L}'’-]*$/u.test(first)) return null;
  const isSingleCase = first === first.toUpperCase() || first === first.toLowerCase();
  return isSingleCase
    ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
    : first;
}

export function timeOfDayGreeting(date: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hour12: false,
      timeZone: 'Europe/Nicosia',
    }).format(date),
  );
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function requestSentence(input: LoginVerificationEmailInput): string {
  const via = input.device ? ` using ${input.device}` : '';
  const near = input.location ? ` near ${input.location}` : '';
  return `Someone just signed in to your Bridge Hive ${input.portalLabel.toLowerCase()} with your password${via}${near}. If that was you, confirm below and you'll go straight to your dashboard.`;
}

export function buildLoginVerificationEmail(input: LoginVerificationEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const requested = formatRequestedAt(input.requestedAt);
  const firstName = greetingFirstName(input.recipientName);
  const greeting = `${timeOfDayGreeting(input.requestedAt)}${firstName ? `, ${firstName}` : ''}`;
  const intro = requestSentence(input);
  const subject = firstName
    ? `${firstName}, confirm your Bridge Hive sign-in`
    : LOGIN_VERIFICATION_SUBJECT;
  const code = formatLoginCode(input.code);

  const details: Array<[string, string]> = [
    ['Account', input.accountEmail],
    ['Portal', input.portalLabel],
    ['Time', requested],
    ...(input.device ? [['Device', input.device] as [string, string]] : []),
    ...(input.location ? [['Location', input.location] as [string, string]] : []),
  ];

  const text = [
    `Bridge Hive — ${input.portalLabel}`,
    '',
    `${greeting},`,
    '',
    intro,
    '',
    'Confirm it was you:',
    input.confirmUrl,
    '',
    `Or enter this code on the sign-in screen: ${code}`,
    '',
    ...details.map(([label, value]) => `${label}: ${value}`),
    '',
    'The link and code work once and expire soon.',
    '',
    "Didn't sign in? Don't click anything. Without this confirmation nobody can open your dashboard. Change your password and contact support@bridgehive.app.",
  ].join('\n');

  const html = buildHtml({
    origin: escapeHtml(input.origin),
    logoUrl: LOGO_URL,
    confirmUrl: escapeHtml(input.confirmUrl),
    code: escapeHtml(code),
    portalLabel: escapeHtml(input.portalLabel),
    greeting: escapeHtml(greeting),
    intro: escapeHtml(intro),
    details: details.map(([label, value]) => [escapeHtml(label), escapeHtml(value)]),
  });

  return { subject, html, text };
}

function formatRequestedAt(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Europe/Nicosia',
    timeZoneName: 'short',
  }).format(date);
}

const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function buildHtml(v: {
  origin: string;
  logoUrl: string;
  confirmUrl: string;
  code: string;
  portalLabel: string;
  greeting: string;
  intro: string;
  details: string[][];
}): string {
  const detailRows = v.details
    .map(
      ([label, value], i) => `
                      <tr>
                        <td style="padding:12px 18px;${i > 0 ? 'border-top:1px solid #e3eaee;' : ''}font-family:${SANS};font-size:12px;line-height:1.4;color:#7d8a92;font-weight:600;letter-spacing:0.04em;width:96px;vertical-align:top;">${label}</td>
                        <td style="padding:12px 18px;${i > 0 ? 'border-top:1px solid #e3eaee;' : ''}font-family:${SANS};font-size:14px;line-height:1.4;color:#102331;font-weight:600;vertical-align:top;word-break:break-word;">${value}</td>
                      </tr>`,
    )
    .join('');

  // Tables + inline styles for Outlook/Gmail; the <style> block only adds
  // progressive motion in clients that support it (Apple Mail, iOS Mail).
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${LOGIN_VERIFICATION_SUBJECT}</title>
<style>
  @keyframes bh-pulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:.35; transform:scale(.8); } }
  @keyframes bh-sheen { 0% { background-position:-200% 0; } 100% { background-position:200% 0; } }
  .bh-live-dot { animation: bh-pulse 1.6s ease-in-out infinite; }
  .bh-stripe { background-image:linear-gradient(90deg,#071d30 0%,#16a6b6 35%,#e0aa18 65%,#16a6b6 85%,#071d30 100%) !important; background-size:200% 100% !important; animation: bh-sheen 6s linear infinite; }
  .bh-cta:hover { background-color:#0e4a63 !important; }
  @media (prefers-reduced-motion: reduce) { .bh-live-dot, .bh-stripe { animation:none !important; } }
  @media only screen and (max-width:600px) {
    .bh-pad { padding-left:22px !important; padding-right:22px !important; }
    .bh-h1 { font-size:23px !important; }
    .bh-code { font-size:28px !important; letter-spacing:0.12em !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#eef3f6;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    ${v.greeting} — confirm it's you signing in to Bridge Hive. Code: ${v.code}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#eef3f6;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:36px 14px 40px 14px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:580px;border-collapse:separate;">

          <!-- Header -->
          <tr>
            <td bgcolor="#071d30" style="background-color:#071d30;background-image:linear-gradient(135deg,#0b2a43 0%,#071d30 55%,#05172a 100%);border-radius:22px 22px 0 0;padding:30px 34px 28px 34px;" class="bh-pad">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td style="vertical-align:middle;padding-right:14px;">
                          <img src="${v.logoUrl}" width="44" height="44" alt="Bridge Hive" style="display:block;border:0;border-radius:12px;width:44px;height:44px;" />
                        </td>
                        <td style="vertical-align:middle;">
                          <div style="font-family:${SANS};font-size:19px;line-height:1.15;color:#ffffff;letter-spacing:-0.01em;font-weight:700;">Bridge Hive</div>
                          <div style="font-family:${SANS};font-size:10.5px;line-height:1.4;color:#e0aa18;letter-spacing:0.2em;text-transform:uppercase;font-weight:700;padding-top:3px;">${v.portalLabel}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
                      <tr>
                        <td style="background-color:#0f3550;border:1px solid #1d4a68;border-radius:999px;padding:6px 12px 6px 10px;font-family:${SANS};font-size:11px;line-height:1;color:#cfe9ee;font-weight:600;white-space:nowrap;">
                          <span class="bh-live-dot" style="display:inline-block;width:7px;height:7px;border-radius:999px;background-color:#2fd3a4;vertical-align:middle;margin-right:6px;"></span><span style="vertical-align:middle;">Sign-in request</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="bh-stripe" bgcolor="#16a6b6" style="height:4px;line-height:4px;font-size:0;background-color:#16a6b6;background-image:linear-gradient(90deg,#071d30 0%,#16a6b6 50%,#e0aa18 100%);">&nbsp;</td>
          </tr>

          <!-- Body -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid #dce5e9;border-right:1px solid #dce5e9;padding:34px 34px 8px 34px;" class="bh-pad">
              <div style="font-family:${SANS};font-size:11px;line-height:1.4;color:#087f8c;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;">Sign-in confirmation</div>
              <div class="bh-h1" style="font-family:${SANS};font-size:26px;line-height:1.25;color:#0b1f2e;letter-spacing:-0.02em;font-weight:700;padding-top:10px;">${v.greeting}</div>
              <div style="font-family:${SANS};font-size:15px;line-height:1.65;color:#4e5f6a;padding-top:12px;">
                ${v.intro}
              </div>
            </td>
          </tr>

          <!-- CTA -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid #dce5e9;border-right:1px solid #dce5e9;padding:24px 34px 6px 34px;" class="bh-pad">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;">
                <tr>
                  <td align="center" bgcolor="#071d30" class="bh-cta" style="border-radius:14px;background-color:#071d30;background-image:linear-gradient(90deg,#071d30 0%,#0e4a63 60%,#0f6f7d 100%);box-shadow:0 10px 24px rgba(7,29,48,0.22);">
                    <a href="${v.confirmUrl}" target="_blank" style="display:block;padding:17px 24px;font-family:${SANS};font-size:15px;line-height:1.2;font-weight:700;color:#ffffff;text-decoration:none;border-radius:14px;letter-spacing:0.01em;">
                      Yes, it was me &mdash; sign in &nbsp;&rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-family:${SANS};font-size:12px;line-height:1.5;color:#7d8a92;text-align:center;padding-top:10px;">
                Signs you in on the device where you open this link.
              </div>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid #dce5e9;border-right:1px solid #dce5e9;padding:22px 34px 0 34px;" class="bh-pad">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">
                <tr>
                  <td style="border-top:1px solid #e3eaee;font-size:0;line-height:0;" width="42%">&nbsp;</td>
                  <td align="center" style="font-family:${SANS};font-size:11px;line-height:1;color:#9aa6ad;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;white-space:nowrap;padding:0 12px;">or use a code</td>
                  <td style="border-top:1px solid #e3eaee;font-size:0;line-height:0;" width="42%">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Code -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid #dce5e9;border-right:1px solid #dce5e9;padding:18px 34px 4px 34px;" class="bh-pad">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;background-color:#f2f8f9;border:1px dashed #9fd4da;border-radius:16px;">
                <tr>
                  <td align="center" style="padding:20px 16px 8px 16px;">
                    <div class="bh-code" style="font-family:${SANS};font-size:34px;line-height:1.15;color:#071d30;font-weight:700;letter-spacing:0.16em;font-variant-numeric:tabular-nums;">${v.code}</div>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 16px 18px 16px;font-family:${SANS};font-size:12px;line-height:1.5;color:#5f6f79;">
                    Reading this on another device? Enter this code on the sign-in screen.
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Details -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid #dce5e9;border-right:1px solid #dce5e9;padding:26px 34px 4px 34px;" class="bh-pad">
              <div style="font-family:${SANS};font-size:11px;line-height:1.4;color:#7d8a92;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;padding-bottom:10px;">Request details</div>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;border:1px solid #e3eaee;border-radius:14px;background-color:#fbfcfd;">${detailRows}
              </table>
            </td>
          </tr>

          <!-- Security notice -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid #dce5e9;border-right:1px solid #dce5e9;border-bottom:1px solid #dce5e9;border-radius:0 0 22px 22px;padding:22px 34px 32px 34px;" class="bh-pad">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;background-color:#fdf6e3;border:1px solid #f0dc9e;border-radius:14px;">
                <tr>
                  <td style="padding:14px 16px;font-family:${SANS};font-size:13px;line-height:1.55;color:#6b5412;">
                    <strong style="color:#4f3d08;">Didn&rsquo;t sign in?</strong> Don&rsquo;t click anything &mdash; without this confirmation nobody can open your dashboard. Change your password and let us know at <a href="mailto:support@bridgehive.app" style="color:#8a6a0c;font-weight:600;text-decoration:underline;">support@bridgehive.app</a>.
                  </td>
                </tr>
              </table>
              <div style="font-family:${SANS};font-size:12px;line-height:1.5;color:#9aa6ad;padding-top:14px;">
                The link and code work once and expire soon. Bridge Hive will never ask you for this code by phone or chat.
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:24px 10px 0 10px;font-family:${SANS};font-size:12px;line-height:1.6;color:#8b979e;">
              Bridge Hive &middot; Healthcare staffing platform<br />
              <a href="${v.origin}" style="color:#087f8c;text-decoration:none;font-weight:600;">bridgehive.app</a>
              &nbsp;&middot;&nbsp;
              <a href="mailto:support@bridgehive.app" style="color:#087f8c;text-decoration:none;font-weight:600;">support@bridgehive.app</a>
              <div style="padding-top:8px;font-size:11px;color:#a5b0b6;">You&rsquo;re receiving this security email because a sign-in to your account was requested.</div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
