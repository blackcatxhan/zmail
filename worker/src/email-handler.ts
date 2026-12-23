import * as PostalMimeModule from 'postal-mime';
import { Env, ParsedEmail } from './types';
import { getMailboxRecord, saveEmail, saveAttachment } from './database';
import { extractOtpCode, isValidWebhookUrl } from './utils';

const PostalMime = PostalMimeModule.default;

/**
 * Handle incoming email message from Cloudflare Email Routing
 */
export async function handleEmail(message: any, env: Env): Promise<void> {
  const parser = new PostalMime();
  const email = await parser.parse(message.raw) as ParsedEmail;

  const rawRecipient =
    (typeof message.to === 'string' && message.to) ||
    email.to?.[0]?.address ||
    '';
  const mailboxAddress = rawRecipient.split('@')[0]?.trim().toLowerCase();

  if (!mailboxAddress) {
    throw new Error('Recipient mailbox address is missing');
  }

  const mailbox = await getMailboxRecord(env.DB, mailboxAddress);

  if (!mailbox) {
    console.log('Mailbox not found:', mailboxAddress);
    if (typeof message.setReject === 'function') {
      message.setReject('Mailbox not found');
    }
    return;
  }

  const fromAddress = email.from?.address || (typeof message.from === 'string' ? message.from : '') || 'unknown';
  const fromName = email.from?.name || '';

  const savedEmail = await saveEmail(env.DB, {
    mailboxId: mailbox.id,
    fromAddress,
    fromName,
    toAddress: rawRecipient || mailboxAddress,
    subject: email.subject || '',
    textContent: email.text || '',
    htmlContent: email.html || '',
    hasAttachments: !!email.attachments?.length,
  });

  if (email.attachments && email.attachments.length > 0) {
    for (const attachment of email.attachments) {
      try {
        const base64Content = arrayBufferToBase64(attachment.content);
        const size = attachment.size || attachment.content.byteLength;

        await saveAttachment(env.DB, {
          emailId: savedEmail.id,
          filename: attachment.filename || 'attachment',
          mimeType: attachment.mimeType || 'application/octet-stream',
          content: base64Content,
          size,
        });
      } catch (attachmentError) {
        console.error(`Failed to save attachment ${attachment.filename}:`, attachmentError);
      }
    }
  }

  // Forward email to configured destination addresses (1..N)
  if (mailbox.forwardTo && mailbox.forwardTo.length > 0) {
    await forwardIncomingEmail(message, env, mailbox.forwardTo, {
      from: fromName ? `${fromName} <${fromAddress}>` : fromAddress,
      to: rawRecipient || mailboxAddress,
      subject: email.subject || '(No Subject)',
      text: email.text || '',
      html: email.html || '',
    });
  }

  // Send webhook notification (Discord / Telegram / custom JSON)
  if (mailbox.webhookUrl && isValidWebhookUrl(mailbox.webhookUrl)) {
    await dispatchWebhook(mailbox.webhookUrl, {
      mailbox: rawRecipient || mailboxAddress,
      from: fromName ? `${fromName} <${fromAddress}>` : fromAddress,
      subject: email.subject || '(No Subject)',
      textPreview: (email.text || '').slice(0, 500),
      otp: extractOtpCode(email.subject, email.text),
      receivedAt: savedEmail.receivedAt,
    });
  }
}

async function forwardIncomingEmail(
  message: any,
  env: Env,
  targets: string[],
  info: { from: string; to: string; subject: string; text: string; html: string }
): Promise<void> {
  await Promise.allSettled(
    targets.map(async target => {
      try {
        if (typeof message.forward === 'function') {
          await message.forward(target);
          return;
        }
      } catch (err) {
        console.error(`Cloudflare message.forward failed for ${target}:`, err);
      }

      // Optional fallback via Resend API when RESEND_API_KEY is configured
      if (env.RESEND_API_KEY) {
        const fromHeader = env.RESEND_FROM || info.to;
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromHeader,
            to: [target],
            subject: `[Fwd] ${info.subject}`,
            text: `Forwarded from ${info.to}\nOriginal From: ${info.from}\n\n${info.text}`,
            html: info.html
              ? `<p><em>Forwarded from ${info.to} | Original From: ${info.from}</em></p><hr/>${info.html}`
              : undefined,
          }),
        });
      }
    })
  );
}

async function dispatchWebhook(
  webhookUrl: string,
  payload: {
    mailbox: string;
    from: string;
    subject: string;
    textPreview: string;
    otp: string | null;
    receivedAt: number;
  }
): Promise<void> {
  try {
    const lowerUrl = webhookUrl.toLowerCase();

    // Discord Webhook format
    if (lowerUrl.includes('discord.com/api/webhooks') || lowerUrl.includes('discordapp.com/api/webhooks')) {
      const fields = [
        { name: 'To', value: payload.mailbox, inline: true },
        { name: 'From', value: payload.from, inline: true },
      ];
      if (payload.otp) {
        fields.push({ name: 'OTP / Code', value: `\`${payload.otp}\``, inline: true });
      }
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          embeds: [
            {
              title: payload.subject,
              description: payload.textPreview || '(No text content)',
              color: 0x4f46e5,
              fields,
              timestamp: new Date(payload.receivedAt * 1000).toISOString(),
            },
          ],
        }),
      });
      return;
    }

    // Telegram Bot API format (e.g. https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<ID>)
    if (lowerUrl.includes('api.telegram.org/bot')) {
      const parsed = new URL(webhookUrl);
      const chatId = parsed.searchParams.get('chat_id');
      const lines = [
        `📩 New Email: ${payload.mailbox}`,
        `From: ${payload.from}`,
        `Subject: ${payload.subject}`,
      ];
      if (payload.otp) {
        lines.push(`🔑 OTP: ${payload.otp}`);
      }
      if (payload.textPreview) {
        lines.push('', payload.textPreview.slice(0, 300));
      }
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(chatId ? { chat_id: chatId } : {}),
          text: lines.join('\n'),
        }),
      });
      return;
    }

    // Generic JSON webhook
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.error('Webhook dispatch failed:', error);
  }
}

/**
 * Convert ArrayBuffer to Base64 string in chunks
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];

  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    chunks.push(String.fromCharCode(...slice));
  }

  return btoa(chunks.join(''));
}
