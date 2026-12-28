const nodemailer = require('nodemailer');

// Submitted values are interpolated into an HTML email, so escape them first.
const esc = (v) =>
  String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = req.body || {};

  // Honeypot: real users never see this field, bots fill it in.
  // Return 200 so the bot thinks it succeeded and doesn't retry.
  if (body.company) {
    return res.status(200).json({ ok: true });
  }

  // Only name + phone are required — the short form converts far better,
  // and we can always ask for details on the callback.
  if (!body.name || !body.phone) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const gclid = esc(body.gclid);
  const clickType = esc(body.clickType) || 'gclid';
  const clickAge = esc(body.clickAge);

  const name = esc(body.name);
  const phone = esc(body.phone);
  const property = esc(body.property);
  const city = esc(body.city);
  const message = esc(body.message);
  const email = esc(body.email);

  // Only trust the address as a reply-to header if it actually looks like one —
  // stops newline-based header injection.
  const replyTo = /^[^\s@<>"]+@[^\s@<>".]+\.[^\s@<>"]+$/.test(String(body.email || '').trim())
    ? String(body.email).trim()
    : process.env.GMAIL_USER;

  // Values are collapsed onto one line before they reach the email, so a submitted
  // value can't inject mail headers or break the "Label: value" shape below.
  const oneLine = (v) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim();

  // Only say "Google Ads" when the lead actually came from one — the label on an
  // organic lead is worse than no label. Same gclid test as the Source line below,
  // so the subject and the body can't disagree. The name goes last so each lead is
  // its own Gmail thread; newlines are stripped from it so a submitted value can't
  // inject extra mail headers, and a blank one never leaves a dangling separator.
  const leadName = oneLine(body.name) || 'Website Lead';
  const subjectLine = body.gclid
    ? `New Quote Request - Google Ads - ${leadName}`
    : `New Request - ${leadName}`;

  // Plain-text twin of the email below, for Zapier's Email Parser. Uses the raw
  // values, not the HTML-escaped ones — an escaped &amp; would land in Jobber.
  // Every field is always present, in a fixed order, as one "Label: value" line:
  // a parser template learns positions, so a row that disappears when it's empty
  // silently breaks every field under it.
  const field = (v) => oneLine(v) || 'none';
  const textBody = [
    'NEW QUOTE REQUEST',
    '',
    `Name: ${field(body.name)}`,
    `Phone: ${field(body.phone)}`,
    `Email: ${field(body.email)}`,
    `City: ${field(body.city)}`,
    `Property: ${field(body.property)}`,
    `Service: ${field(body.service)}`,
    `Source: ${body.gclid ? 'Google Ads' : 'Direct or organic'}`,
    `ClickType: ${field(body.clickType)}`,
    `ClickId: ${field(body.gclid)}`,
    `ClickAge: ${field(body.clickAge)}`,
    `Message: ${field(body.message)}`,
    '',
    '=== END ===',
  ].join('\n');

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_PASS,
    },
  });

  const mailOptions = {
    from: `"TCR Landing Page" <${process.env.GMAIL_USER}>`,
    to: process.env.GMAIL_USER,
    replyTo,
    // Optional: a Zapier Email Parser mailbox (parser.zapier.com). Unset is fine —
    // nodemailer ignores an undefined bcc.
    bcc: process.env.PARSER_EMAIL || undefined,
    subject: subjectLine,
    text: textBody,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="background:#1a3d18;padding:24px 32px;">
          <h1 style="color:#fff;margin:0;font-size:22px;">New Quote Request</h1>
          <p style="color:rgba(255,255,255,.7);margin:6px 0 0;font-size:14px;">TCR Brush Removal — Landing Page</p>
        </div>
        <div style="padding:32px;border:1px solid #e2e2e2;border-top:none;">
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #eee;color:#6b7280;font-size:14px;width:140px;">Name</td>
              <td style="padding:10px 0;border-bottom:1px solid #eee;font-weight:600;">${name}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #eee;color:#6b7280;font-size:14px;">Phone</td>
              <td style="padding:10px 0;border-bottom:1px solid #eee;font-weight:600;"><a href="tel:${phone}" style="color:#2e5c28;">${phone}</a></td>
            </tr>
            ${email ? `<tr>
              <td style="padding:10px 0;border-bottom:1px solid #eee;color:#6b7280;font-size:14px;">Email</td>
              <td style="padding:10px 0;border-bottom:1px solid #eee;"><a href="mailto:${email}" style="color:#2e5c28;">${email}</a></td>
            </tr>` : ''}
            ${city ? `<tr>
              <td style="padding:10px 0;border-bottom:1px solid #eee;color:#6b7280;font-size:14px;">City / Area</td>
              <td style="padding:10px 0;border-bottom:1px solid #eee;">${city}</td>
            </tr>` : ''}
            ${property ? `<tr>
              <td style="padding:10px 0;border-bottom:1px solid #eee;color:#6b7280;font-size:14px;">Property Type</td>
              <td style="padding:10px 0;border-bottom:1px solid #eee;">${property}</td>
            </tr>` : ''}
            ${message ? `<tr>
              <td style="padding:10px 0;color:#6b7280;font-size:14px;vertical-align:top;">Message</td>
              <td style="padding:10px 0;white-space:pre-wrap;">${message}</td>
            </tr>` : ''}
          </table>
          ${gclid ? `
          <div style="margin-top:28px;padding:16px 20px;background:#eef5ec;border-left:4px solid #4a8c40;">
            <div style="font-size:13px;font-weight:700;color:#2e5c28;margin-bottom:6px;">CAME FROM A GOOGLE AD${clickAge ? ` &middot; clicked ${clickAge}` : ''}</div>
            <div style="font-size:12px;color:#6b7280;margin-bottom:4px;">${clickType} (keep this to report the job value back to Google)</div>
            <code style="font-size:12px;color:#1c1c1c;word-break:break-all;">${gclid}</code>
          </div>` : `
          <div style="margin-top:28px;padding:16px 20px;background:#f5f0e8;border-left:4px solid #b8860b;">
            <div style="font-size:13px;font-weight:700;color:#8a6508;">NOT FROM A GOOGLE AD</div>
            <div style="font-size:12px;color:#6b7280;margin-top:4px;">Direct visit, organic search, or a shared link.</div>
          </div>`}

          <div style="margin-top:16px;padding:16px 20px;background:#f0f0f0;font-size:13px;color:#6b7280;">
            Submitted from TCR Brush Removal landing page
          </div>
        </div>
      </div>
    `,
  };

  // Also save the lead in the TCR lead system, which lives on the main site and
  // sends the customer's auto-reply. The email above is what counts as success:
  // if the main site is slow or down, this is logged and the form still works.
  const saved = fetch('https://tcrremoval.com/api/lead/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: body.name, phone: body.phone, email: body.email, city: body.city, property: body.property,
      service: body.service, message: body.message, gclid: body.gclid, clickType: body.clickType,
    }),
    signal: AbortSignal.timeout(8000),
  }).then(
    (r) => { if (!r.ok) console.error('Lead not saved, main site answered', r.status); },
    (err) => console.error('Lead not saved:', err.message)
  );

  try {
    // Wait for both even if the email fails, or the function can be frozen mid-save.
    const [notified] = await Promise.allSettled([transporter.sendMail(mailOptions), saved]);
    if (notified.status === 'rejected') throw notified.reason;
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Mail error:', err);
    return res.status(500).json({ error: 'Failed to send email' });
  }
};
