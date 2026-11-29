/**
 * POST /api/contact: the Contact Me window sends visitors' messages here,
 * and they're e-mailed to you with Nodemailer through Gmail (free; Gmail
 * allows about 500 messages a day).
 *
 * Environment variables (.env.local locally, Vercel settings in production):
 *   GMAIL_USER          the Gmail address that sends the mail
 *   GMAIL_APP_PASSWORD  a Google "App password" for that account (not your normal password)
 *   CONTACT_TO          where messages arrive (optional; defaults to GMAIL_USER)
 *
 * Security: secrets stay on the server; only this site may call it; every
 * field is checked again here; mail is plain text with the visitor only in
 * Reply-To (no header or HTML injection); bots are filtered by a hidden field
 * and a typing-time check; and each visitor is limited to 5 messages per 10
 * minutes. Errors never reveal server details.
 */
const nodemailer = require('nodemailer');

const LIMITS = { name: 80, email: 254, subject: 150, message: 5000 };
const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,24}$/i;
const RATE = { windowMs: 10 * 60 * 1000, max: 5 };
const hits = new Map(); // visitor IP -> send times (best effort: per server instance)

let transport = null;
function mailer() {
  transport ||= nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: process.env.GMAIL_USER, pass: String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, '') },
  });
  return transport;
}

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

/** Browsers always send Origin with a POST; it must be this site. */
function fromThisSite(req) {
  try {
    return !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body; // Vercel parses JSON for us
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) {
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 20000) throw Object.assign(new Error('too large'), { status: 413 });
    }
  }
  return JSON.parse(raw || '{}');
}

const oneLine = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim();
const multiLine = (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

/** The same rules as the form in js/apps.js. Returns the clean message or { error }. */
function validate(data) {
  const name = oneLine(data.name);
  const email = oneLine(data.email);
  const subject = oneLine(data.subject);
  const message = multiLine(data.message);
  if (!name) return { error: 'Please type your name.' };
  if (name.length > LIMITS.name) return { error: `Your name can be at most ${LIMITS.name} characters.` };
  if (email.length > LIMITS.email || !EMAIL.test(email)) return { error: 'Please type a valid e-mail address, so I can reply to you.' };
  if (subject.length > LIMITS.subject) return { error: `The subject can be at most ${LIMITS.subject} characters.` };
  if (!message) return { error: 'Please type a message.' };
  if (message.length > LIMITS.message) return { error: `Your message can be at most ${LIMITS.message.toLocaleString('en-US')} characters.` };
  return { name, email, subject, message };
}

function tooMany(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE.windowMs);
  if (recent.length >= RATE.max) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear(); // keep memory bounded
  return false;
}

module.exports = async function contact(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(res, 405, { ok: false, error: 'Method not allowed.' });
  }
  if (!fromThisSite(req)) return reply(res, 403, { ok: false, error: 'Forbidden.' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return reply(res, 415, { ok: false, error: 'Unsupported request.' });
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    console.error('contact: GMAIL_USER and GMAIL_APP_PASSWORD are not set');
    return reply(res, 503, { ok: false, error: 'Messages can’t be sent from this site right now.' });
  }

  let data;
  try {
    data = await readBody(req);
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > 20000) throw Object.assign(new Error('bad body'), { status: 413 });
  } catch (err) {
    return reply(res, err.status === 413 ? 413 : 400, { ok: false, error: 'Invalid request.' });
  }

  // Bots fill in the hidden "website" field, or post faster than anyone types:
  // answer as if it worked, and send nothing.
  if (data.website || (typeof data.elapsed === 'number' && data.elapsed < 2500)) return reply(res, 200, { ok: true });

  const msg = validate(data);
  if (msg.error) return reply(res, 400, { ok: false, error: msg.error });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
  if (tooMany(ip)) return reply(res, 429, { ok: false, error: 'You’ve sent several messages in a short time. Please wait a few minutes and try again.' });

  try {
    await mailer().sendMail({
      from: { name: 'Portfolio XP', address: process.env.GMAIL_USER },
      to: process.env.CONTACT_TO || process.env.GMAIL_USER,
      replyTo: { name: msg.name, address: msg.email },
      subject: `Portfolio: ${msg.subject || `Message from ${msg.name}`}`,
      text: [
        'New message from your portfolio',
        '',
        `Name:    ${msg.name}`,
        `E-mail:  ${msg.email}`,
        `Subject: ${msg.subject || '(none)'}`,
        '',
        msg.message,
        '',
        '--',
        `Reply to this e-mail to answer ${msg.name} directly.`,
      ].join('\n'),
    });
    return reply(res, 200, { ok: true });
  } catch (err) {
    console.error('contact: sending failed:', err && (err.code || err.responseCode), err && err.message);
    return reply(res, 502, { ok: false, error: 'The message couldn’t be sent right now.' });
  }
};
