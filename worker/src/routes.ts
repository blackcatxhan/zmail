import { Hono, Context } from 'hono';
import { cors } from 'hono/cors';
import { Env, SendEmailParams, ParsedEmail, MailboxRecord } from './types';
import {
  createMailbox,
  getMailboxRecord,
  getMailboxById,
  toPublicMailbox,
  extendMailbox,
  updateMailboxSettings,
  deleteMailbox,
  getEmails,
  getEmail,
  deleteEmail,
  getAttachments,
  getAttachment,
  checkRateLimit,
  getRateLimitStatus,
  resetRateLimit,
} from './database';
import {
  generateRandomAddress,
  isValidEmailAddress,
  isValidWebhookUrl,
  hashMailboxPassword,
  sendEmail,
} from './utils';
import { parseRawEmail } from './email-builder';

const app = new Hono<{ Bindings: Env }>();

// CORS middleware
app.use(
  '/*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-Mailbox-Password'],
    maxAge: 86400,
  })
);

function getClientIp(c: Context<{ Bindings: Env }>): string {
  return (
    c.req.header('CF-Connecting-IP') ||
    c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

const PIN_MAX_FAILURES = 8;
const PIN_WINDOW_SECONDS = 600; // 10 minutes

async function checkMailboxAuth(
  c: Context<{ Bindings: Env }>,
  record: MailboxRecord,
  explicitPassword?: string
): Promise<Response | null> {
  if (!record.passwordHash) return null;

  const provided =
    explicitPassword ??
    c.req.header('X-Mailbox-Password') ??
    c.req.query('password') ??
    '';

  // Initial probe without a password should prompt for unlock without burning attempts
  if (!provided) {
    return c.json({ success: false, requiresPassword: true, error: 'Password required' }, 401);
  }

  const ip = getClientIp(c);
  const failKey = `pinfail:${ip}:${record.address}`;

  const status = await getRateLimitStatus(c.env.DB, failKey, PIN_MAX_FAILURES, PIN_WINDOW_SECONDS);
  if (!status.allowed) {
    c.header('Retry-After', String(status.retryAfter));
    return c.json(
      {
        success: false,
        rateLimited: true,
        retryAfter: status.retryAfter,
        error: 'Too many failed PIN attempts, please try again later',
      },
      429
    );
  }

  const computed = await hashMailboxPassword(record.address, provided);
  if (computed === record.passwordHash) {
    await resetRateLimit(c.env.DB, failKey);
    return null;
  }

  const failRate = await checkRateLimit(c.env.DB, failKey, PIN_MAX_FAILURES, PIN_WINDOW_SECONDS);
  if (!failRate.allowed) {
    c.header('Retry-After', String(failRate.retryAfter));
    return c.json(
      {
        success: false,
        rateLimited: true,
        retryAfter: failRate.retryAfter,
        error: 'Too many failed PIN attempts, please try again later',
      },
      429
    );
  }

  return c.json({ success: false, requiresPassword: true, error: 'Incorrect password' }, 401);
}

// Health check
app.get('/', c => {
  return c.json({ status: 'ok', message: 'Temporary email system API is running' });
});

// Optional send-email endpoint
app.post('/api/send-email', async c => {
  try {
    const body = (await c.req.json()) as SendEmailParams;

    if (!body.fromAddress || typeof body.fromAddress !== 'string') {
      return c.json({ success: false, error: 'From address is required' }, 400);
    }
    if (!body.toAddress || typeof body.toAddress !== 'string') {
      return c.json({ success: false, error: 'To address is required' }, 400);
    }
    if (!isValidEmailAddress(body.toAddress)) {
      return c.json({ success: false, error: 'Invalid recipient email address' }, 400);
    }
    if (!body.subject || typeof body.subject !== 'string') {
      return c.json({ success: false, error: 'Subject is required' }, 400);
    }
    if (!body.textContent && !body.htmlContent) {
      return c.json({ success: false, error: 'Email content is required' }, 400);
    }

    const result = await sendEmail(
      body.fromAddress,
      body.toAddress,
      body.toName || '',
      body.subject,
      body.textContent || '',
      body.htmlContent || ''
    );

    if (result.success) {
      return c.json({ success: true, message: 'Email sent successfully' });
    }
    return c.json({ success: false, error: result.error || 'Failed to send email' }, 500);
  } catch (error) {
    console.error('Failed to send email:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to send email',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Parse raw email endpoint (for testing)
app.post('/api/parse-email', async c => {
  try {
    const body = await c.req.text();
    if (!body) {
      return c.json({ success: false, error: 'No email content provided' }, 400);
    }

    const encoder = new TextEncoder();
    const rawEmail = encoder.encode(body);
    const parsedEmail = (await parseRawEmail(rawEmail)) as ParsedEmail;

    return c.json({
      success: true,
      email: {
        subject: parsedEmail.subject,
        from: parsedEmail.from,
        to: parsedEmail.to,
        text: parsedEmail.text,
        html: parsedEmail.html,
        hasAttachments: !!parsedEmail.attachments?.length,
        attachmentsCount: parsedEmail.attachments?.length || 0,
      },
    });
  } catch (error) {
    console.error('Failed to parse email:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to parse email',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Create or reopen mailbox (with IP rate limiting + optional PIN protection)
app.post('/api/mailboxes', async c => {
  try {
    const ip = getClientIp(c);
    const rate = await checkRateLimit(c.env.DB, `create:${ip}`, 20, 600);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfter));
      return c.json(
        {
          success: false,
          error: 'Too many requests, please try again later',
          retryAfter: rate.retryAfter,
        },
        429
      );
    }

    let body: {
      address?: unknown;
      expiresInHours?: unknown;
      openIfExists?: unknown;
      password?: unknown;
    } = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    if (body.address !== undefined && typeof body.address !== 'string') {
      return c.json({ success: false, error: 'Invalid email address' }, 400);
    }

    if (body.password !== undefined && typeof body.password !== 'string') {
      return c.json({ success: false, error: 'Invalid password' }, 400);
    }

    const expiresInHours = 24;
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';

    let address: string;
    if (body.address && body.address.trim()) {
      const normalized = body.address.trim().toLowerCase();
      if (!/^[a-z0-9._-]{1,64}$/.test(normalized)) {
        return c.json({ success: false, error: 'Invalid email address' }, 400);
      }
      address = normalized;
    } else {
      address = generateRandomAddress();
    }

    const existingMailbox = await getMailboxRecord(c.env.DB, address);
    if (existingMailbox) {
      if (body.openIfExists === true) {
        const authError = await checkMailboxAuth(c, existingMailbox, rawPassword || undefined);
        if (authError) return authError;
        return c.json({
          success: true,
          mailbox: toPublicMailbox(existingMailbox),
          existed: true,
        });
      }
      return c.json({ success: false, error: 'Address already exists' }, 400);
    }

    const passwordHash = rawPassword ? await hashMailboxPassword(address, rawPassword) : null;

    const mailbox = await createMailbox(c.env.DB, {
      address,
      expiresInHours,
      ipAddress: ip,
      passwordHash,
    });

    return c.json({ success: true, mailbox, existed: false });
  } catch (error) {
    console.error('Failed to create mailbox:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to create mailbox',
        message: error instanceof Error ? error.message : String(error),
      },
      400
    );
  }
});

// Extend mailbox TTL (+24h)
app.post('/api/mailboxes/:address/extend', async c => {
  try {
    const ip = getClientIp(c);
    const rate = await checkRateLimit(c.env.DB, `extend:${ip}`, 10, 600);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfter));
      return c.json(
        {
          success: false,
          error: 'Too many requests, please try again later',
          retryAfter: rate.retryAfter,
        },
        429
      );
    }

    const address = c.req.param('address');
    const record = await getMailboxRecord(c.env.DB, address);
    if (!record) {
      return c.json({ success: false, error: 'Mailbox not found' }, 404);
    }
    const authError = await checkMailboxAuth(c, record);
    if (authError) return authError;

    const mailbox = await extendMailbox(c.env.DB, address, 24);
    if (!mailbox) {
      return c.json({ success: false, error: 'Mailbox not found' }, 404);
    }

    return c.json({ success: true, mailbox });
  } catch (error) {
    console.error('Failed to extend mailbox:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to extend mailbox',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Update mailbox settings (PIN password, multi-email forwarding, webhook URL)
app.put('/api/mailboxes/:address/settings', async c => {
  try {
    const ip = getClientIp(c);
    const rate = await checkRateLimit(c.env.DB, `settings:${ip}`, 20, 600);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfter));
      return c.json(
        {
          success: false,
          error: 'Too many requests, please try again later',
          retryAfter: rate.retryAfter,
        },
        429
      );
    }

    const address = c.req.param('address');
    const record = await getMailboxRecord(c.env.DB, address);
    if (!record) {
      return c.json({ success: false, error: 'Mailbox not found' }, 404);
    }
    const authError = await checkMailboxAuth(c, record);
    if (authError) return authError;

    const body = (await c.req.json()) as {
      password?: string | null;
      removePassword?: boolean;
      forwardTo?: string[];
      webhookUrl?: string | null;
    };

    let nextPasswordHash: string | null | undefined = undefined;
    if (body.removePassword === true) {
      nextPasswordHash = null;
    } else if (typeof body.password === 'string' && body.password.trim().length > 0) {
      if (body.password.trim().length < 4 || body.password.trim().length > 64) {
        return c.json(
          { success: false, error: 'Password must be between 4 and 64 characters' },
          400
        );
      }
      nextPasswordHash = await hashMailboxPassword(record.address, body.password.trim());
    }

    let nextForwardTo: string[] | undefined = undefined;
    if (body.forwardTo !== undefined) {
      if (!Array.isArray(body.forwardTo)) {
        return c.json({ success: false, error: 'Invalid forwardTo list' }, 400);
      }
      const cleaned = Array.from(
        new Set(body.forwardTo.map(e => String(e).trim().toLowerCase()).filter(Boolean))
      );
      if (cleaned.length > 5) {
        return c.json(
          { success: false, error: 'Maximum 5 forwarding email addresses allowed' },
          400
        );
      }
      for (const emailAddr of cleaned) {
        if (!isValidEmailAddress(emailAddr)) {
          return c.json({ success: false, error: `Invalid email address: ${emailAddr}` }, 400);
        }
      }
      nextForwardTo = cleaned;
    }

    let nextWebhookUrl: string | null | undefined = undefined;
    if (body.webhookUrl !== undefined) {
      const trimmedUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
      if (trimmedUrl && !isValidWebhookUrl(trimmedUrl)) {
        return c.json({ success: false, error: 'Invalid webhook URL' }, 400);
      }
      nextWebhookUrl = trimmedUrl || null;
    }

    const updated = await updateMailboxSettings(c.env.DB, record.address, {
      passwordHash: nextPasswordHash,
      forwardTo: nextForwardTo,
      webhookUrl: nextWebhookUrl,
    });

    if (!updated) {
      return c.json({ success: false, error: 'Mailbox not found' }, 404);
    }

    return c.json({ success: true, mailbox: updated });
  } catch (error) {
    console.error('Failed to update mailbox settings:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to update mailbox settings',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Get mailbox info
app.get('/api/mailboxes/:address', async c => {
  try {
    const address = c.req.param('address');
    const record = await getMailboxRecord(c.env.DB, address);

    if (!record) {
      return c.json({ success: false, error: 'Mailbox not found' }, 404);
    }

    const authError = await checkMailboxAuth(c, record);
    if (authError) return authError;

    return c.json({ success: true, mailbox: toPublicMailbox(record) });
  } catch (error) {
    console.error('Failed to fetch mailbox:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to fetch mailbox',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Delete mailbox
app.delete('/api/mailboxes/:address', async c => {
  try {
    const address = c.req.param('address');
    const record = await getMailboxRecord(c.env.DB, address);
    if (record) {
      const authError = await checkMailboxAuth(c, record);
      if (authError) return authError;
    }

    await deleteMailbox(c.env.DB, address);
    return c.json({ success: true });
  } catch (error) {
    console.error('Failed to delete mailbox:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to delete mailbox',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// List emails for mailbox
app.get('/api/mailboxes/:address/emails', async c => {
  try {
    const address = c.req.param('address');
    const record = await getMailboxRecord(c.env.DB, address);

    if (!record) {
      return c.json({ success: false, error: 'Mailbox not found' }, 404);
    }

    const authError = await checkMailboxAuth(c, record);
    if (authError) return authError;

    const emails = await getEmails(c.env.DB, record.id);
    return c.json({ success: true, emails });
  } catch (error) {
    console.error('Failed to fetch emails:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to fetch emails',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Get email detail
app.get('/api/emails/:id', async c => {
  try {
    const id = c.req.param('id');
    const email = await getEmail(c.env.DB, id);

    if (!email) {
      return c.json({ success: false, error: 'Email not found' }, 404);
    }

    const owner = await getMailboxById(c.env.DB, email.mailboxId);
    if (owner) {
      const authError = await checkMailboxAuth(c, owner);
      if (authError) return authError;
    }

    return c.json({ success: true, email });
  } catch (error) {
    console.error('Failed to fetch email detail:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to fetch email detail',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// List email attachments
app.get('/api/emails/:id/attachments', async c => {
  try {
    const id = c.req.param('id');
    const email = await getEmail(c.env.DB, id);
    if (!email) {
      return c.json({ success: false, error: 'Email not found' }, 404);
    }

    const owner = await getMailboxById(c.env.DB, email.mailboxId);
    if (owner) {
      const authError = await checkMailboxAuth(c, owner);
      if (authError) return authError;
    }

    const attachments = await getAttachments(c.env.DB, id);
    return c.json({ success: true, attachments });
  } catch (error) {
    console.error('Failed to fetch attachments:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to fetch attachments',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Get/download attachment
app.get('/api/attachments/:id', async c => {
  try {
    const id = c.req.param('id');
    const attachment = await getAttachment(c.env.DB, id);

    if (!attachment) {
      return c.json({ success: false, error: 'Attachment not found' }, 404);
    }

    const email = await getEmail(c.env.DB, attachment.emailId);
    if (email) {
      const owner = await getMailboxById(c.env.DB, email.mailboxId);
      if (owner) {
        const authError = await checkMailboxAuth(c, owner);
        if (authError) return authError;
      }
    }

    const download = c.req.query('download') === 'true';
    const inline = c.req.query('inline') === 'true';

    if (download || inline) {
      const binaryContent = atob(attachment.content);
      const bytes = new Uint8Array(binaryContent.length);
      for (let i = 0; i < binaryContent.length; i++) {
        bytes[i] = binaryContent.charCodeAt(i);
      }

      const disposition = inline ? 'inline' : 'attachment';
      const encodedFilename = encodeURIComponent(attachment.filename);
      const safeAsciiFilename = attachment.filename.replace(/[^\x20-\x7E]|["\\]/g, '_');

      c.header('Content-Type', attachment.mimeType || 'application/octet-stream');
      c.header('X-Content-Type-Options', 'nosniff');
      c.header(
        'Content-Disposition',
        `${disposition}; filename="${safeAsciiFilename}"; filename*=UTF-8''${encodedFilename}`
      );

      return c.body(bytes);
    }

    return c.json({
      success: true,
      attachment: {
        id: attachment.id,
        emailId: attachment.emailId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        size: attachment.size,
        createdAt: attachment.createdAt,
        isLarge: attachment.isLarge,
        chunksCount: attachment.chunksCount,
      },
    });
  } catch (error) {
    console.error('Failed to fetch attachment:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to fetch attachment',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Delete email
app.delete('/api/emails/:id', async c => {
  try {
    const id = c.req.param('id');
    const email = await getEmail(c.env.DB, id);
    if (email) {
      const owner = await getMailboxById(c.env.DB, email.mailboxId);
      if (owner) {
        const authError = await checkMailboxAuth(c, owner);
        if (authError) return authError;
      }
    }

    await deleteEmail(c.env.DB, id);
    return c.json({ success: true });
  } catch (error) {
    console.error('Failed to delete email:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to delete email',
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// Debug endpoint
app.get('/api/debug/db', c => {
  return c.json({
    dbDefined: !!c.env.DB,
    dbType: typeof c.env.DB,
    dbMethods: c.env.DB ? Object.keys(c.env.DB) : [],
  });
});

export default app;
