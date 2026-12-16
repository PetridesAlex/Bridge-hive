import 'server-only';

export const LOGIN_VERIFICATION_SUBJECT = 'Confirm your Bridge Hive sign-in';

export type LoginVerificationEmailInput = {
  origin: string;
  confirmUrl: string;
  code: string;
  portalLabel: string;
  requestedAt: Date;
};

export function buildLoginVerificationEmail(input: LoginVerificationEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const requested = formatRequestedAt(input.requestedAt);

  const text = [
    `Bridge Hive — ${input.portalLabel}`,
    '',
    'Someone signed in to your Bridge Hive account with your password.',
    'If this was you, confirm the sign-in:',
    '',
    input.confirmUrl,
    '',
    `Or enter this code on the sign-in page: ${input.code}`,
    '',
    `Requested: ${requested}`,
    'The link and code expire soon and can be used once.',
    '',
    'If this was not you, do not click the link. Change your password right away.',
  ].join('\n');

  const html = buildHtml({
    origin: escapeHtml(input.origin),
    logoUrl: escapeHtml(`${input.origin}/brand/bridge-hive-logo-v2-180.png`),
    confirmUrl: escapeHtml(input.confirmUrl),
    code: escapeHtml(input.code),
    portalLabel: escapeHtml(input.portalLabel),
    requested: escapeHtml(requested),
  });

  return { subject: LOGIN_VERIFICATION_SUBJECT, html, text };
}

function formatRequestedAt(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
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
  requested: string;
}): string {
  // Table + inline styles for broad email-client support.
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${LOGIN_VERIFICATION_SUBJECT}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7f9;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    Confirm it was you signing in to Bridge Hive. Your code is ${v.code}.
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f4f7f9;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;border-collapse:collapse;">
          <tr>
            <td style="padding:0 0 18px 0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                <tr>
                  <td style="vertical-align:middle;padding-right:12px;">
                    <img src="${v.logoUrl}" width="40" height="40" alt="Bridge Hive" style="display:block;border:0;border-radius:10px;width:40px;height:40px;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.2;color:#071d30;letter-spacing:-0.02em;">Bridge Hive</div>
                    <div style="font-family:${SANS};font-size:11px;line-height:1.4;color:#7d8a92;letter-spacing:0.16em;text-transform:uppercase;font-weight:600;padding-top:2px;">${v.portalLabel}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#ffffff;border:1px solid #dce5e9;border-radius:18px;overflow:hidden;box-shadow:0 10px 40px rgba(7,29,48,0.06);">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">
                <tr>
                  <td style="height:4px;line-height:4px;font-size:0;background-color:#071d30;">&nbsp;</td>
                  <td style="height:4px;line-height:4px;font-size:0;background-color:#16a6b6;">&nbsp;</td>
                  <td style="height:4px;line-height:4px;font-size:0;background-color:#e0aa18;">&nbsp;</td>
                </tr>
              </table>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">
                <tr>
                  <td style="padding:28px 28px 8px 28px;">
                    <div style="font-family:${SANS};font-size:11px;line-height:1.4;color:#087f8c;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;">Sign-in confirmation</div>
                    <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;color:#102331;letter-spacing:-0.02em;padding-top:8px;">Was this you?</div>
                    <div style="font-family:${SANS};font-size:15px;line-height:1.55;color:#5f6f79;padding-top:12px;">
                      Someone signed in to your Bridge Hive account with your password on ${v.requested}. Confirm to finish signing in.
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:22px 28px 6px 28px;" align="left">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td align="center" bgcolor="#071d30" style="border-radius:999px;background-color:#071d30;">
                          <a href="${v.confirmUrl}" style="display:inline-block;padding:14px 22px;font-family:${SANS};font-size:14px;line-height:1;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">
                            Yes, it was me — sign in
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px 28px 8px 28px;">
                    <div style="font-family:${SANS};font-size:13px;line-height:1.5;color:#5f6f79;">Reading this on a different device? Enter this code on the sign-in screen instead:</div>
                    <div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:28px;line-height:1.2;color:#102331;font-weight:700;letter-spacing:0.28em;padding-top:10px;">${v.code}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 28px 28px 28px;">
                    <div style="font-family:${SANS};font-size:12px;line-height:1.5;color:#7d8a92;">
                      The link and code expire soon and work once. If this wasn't you, don't click anything and change your password right away.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 8px 0 8px;font-family:${SANS};font-size:12px;line-height:1.5;color:#7d8a92;text-align:center;">
              Bridge Hive · Healthcare staffing platform<br />
              <a href="${v.origin}" style="color:#087f8c;text-decoration:none;">bridgehive.app</a>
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
