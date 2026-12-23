import { D1Database } from '@cloudflare/workers-types';
import { 
  Mailbox, 
  MailboxRecord,
  CreateMailboxParams, 
  UpdateMailboxSettingsParams,
  Email, 
  SaveEmailParams, 
  EmailListItem,
  Attachment,
  AttachmentListItem,
  SaveAttachmentParams
} from './types';
import { 
  generateId, 
  getCurrentTimestamp, 
  calculateExpiryTimestamp 
} from './utils';

// 附件分块大小（字节）
const CHUNK_SIZE = 500000; // 约500KB

let dbInitialized = false;

/**
 * 初始化数据库
 * @param db 数据库实例
 */
export async function initializeDatabase(db: D1Database, force = false): Promise<void> {
  if (dbInitialized && !force) {
    return;
  }
  try {
    // 创建邮箱表
    await db.exec(`CREATE TABLE IF NOT EXISTS mailboxes (id TEXT PRIMARY KEY, address TEXT UNIQUE NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, ip_address TEXT, last_accessed INTEGER NOT NULL, password_hash TEXT, forward_to TEXT, webhook_url TEXT);`);

    // 兼容旧数据库的列迁移
    const migrations = [
      `ALTER TABLE mailboxes ADD COLUMN password_hash TEXT;`,
      `ALTER TABLE mailboxes ADD COLUMN forward_to TEXT;`,
      `ALTER TABLE mailboxes ADD COLUMN webhook_url TEXT;`,
    ];
    for (const sql of migrations) {
      try {
        await db.exec(sql);
      } catch {
        // Column already exists
      }
    }

    // 创建速率限制表
    await db.exec(`CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL);`);
    
    // 创建邮件表
    await db.exec(`CREATE TABLE IF NOT EXISTS emails (id TEXT PRIMARY KEY, mailbox_id TEXT NOT NULL, from_address TEXT NOT NULL, from_name TEXT, to_address TEXT NOT NULL, subject TEXT, text_content TEXT, html_content TEXT, received_at INTEGER NOT NULL, has_attachments BOOLEAN DEFAULT FALSE, is_read BOOLEAN DEFAULT FALSE, FOREIGN KEY (mailbox_id) REFERENCES mailboxes(id) ON DELETE CASCADE);`);
    
    // 创建附件表
    await db.exec(`CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, email_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, content TEXT, size INTEGER NOT NULL, created_at INTEGER NOT NULL, is_large BOOLEAN DEFAULT FALSE, chunks_count INTEGER DEFAULT 0, FOREIGN KEY (email_id) REFERENCES emails(id) ON DELETE CASCADE);`);
    
    // 创建附件块表
    await db.exec(`CREATE TABLE IF NOT EXISTS attachment_chunks (id TEXT PRIMARY KEY, attachment_id TEXT NOT NULL, chunk_index INTEGER NOT NULL, content TEXT NOT NULL, FOREIGN KEY (attachment_id) REFERENCES attachments(id) ON DELETE CASCADE);`);
    
    // 创建索引
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_mailboxes_address ON mailboxes(address);`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_mailboxes_expires_at ON mailboxes(expires_at);`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_emails_mailbox_id ON emails(mailbox_id);`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_emails_received_at ON emails(received_at);`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_attachments_email_id ON attachments(email_id);`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_attachment_chunks_attachment_id ON attachment_chunks(attachment_id);`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_attachment_chunks_chunk_index ON attachment_chunks(chunk_index);`);
    
    dbInitialized = true;
    console.log('数据库初始化成功');
  } catch (error) {
    dbInitialized = false;
    console.error('数据库初始化失败:', error);
    // 抛出错误，让上层处理
    throw new Error(`数据库初始化失败: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function parseForwardTo(raw: unknown): string[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return raw
      .split(/[\s,;]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }
}

function mapMailboxRow(result: Record<string, unknown>, lastAccessedOverride?: number): MailboxRecord {
  const passwordHash = (result.password_hash as string | null) || null;
  return {
    id: result.id as string,
    address: result.address as string,
    createdAt: result.created_at as number,
    expiresAt: result.expires_at as number,
    ipAddress: (result.ip_address as string) || '',
    lastAccessed: lastAccessedOverride ?? (result.last_accessed as number),
    isProtected: Boolean(passwordHash),
    passwordHash,
    forwardTo: parseForwardTo(result.forward_to),
    webhookUrl: (result.webhook_url as string) || '',
  };
}

export function toPublicMailbox(record: MailboxRecord): Mailbox {
  const { passwordHash: _ignored, ...pub } = record;
  return pub;
}

/**
 * 创建邮箱
 * @param db 数据库实例
 * @param params 参数
 * @returns 创建的邮箱
 */
export async function createMailbox(db: D1Database, params: CreateMailboxParams): Promise<Mailbox> {
  const now = getCurrentTimestamp();
  const passwordHash = params.passwordHash || null;
  const mailbox: Mailbox = {
    id: generateId(),
    address: params.address.trim().toLowerCase(),
    createdAt: now,
    expiresAt: calculateExpiryTimestamp(params.expiresInHours),
    ipAddress: params.ipAddress,
    lastAccessed: now,
    isProtected: Boolean(passwordHash),
    forwardTo: [],
    webhookUrl: '',
  };
  
  await db
    .prepare(
      `INSERT INTO mailboxes (id, address, created_at, expires_at, ip_address, last_accessed, password_hash, forward_to, webhook_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      mailbox.id,
      mailbox.address,
      mailbox.createdAt,
      mailbox.expiresAt,
      mailbox.ipAddress,
      mailbox.lastAccessed,
      passwordHash,
      '[]',
      ''
    )
    .run();
  
  return mailbox;
}

/**
 * 获取完整邮箱记录（含密码哈希，供内部鉴权和邮件处理使用）
 */
export async function getMailboxRecord(db: D1Database, address: string): Promise<MailboxRecord | null> {
  const now = getCurrentTimestamp();
  const normalizedAddress = address.trim().toLowerCase();
  const result = await db
    .prepare(
      `SELECT id, address, created_at, expires_at, ip_address, last_accessed, password_hash, forward_to, webhook_url FROM mailboxes WHERE address = ? AND expires_at > ?`
    )
    .bind(normalizedAddress, now)
    .first();
  
  if (!result) return null;
  
  await db.prepare(`UPDATE mailboxes SET last_accessed = ? WHERE id = ?`).bind(now, result.id).run();
  
  return mapMailboxRow(result as Record<string, unknown>, now);
}

/**
 * 根据 ID 获取邮箱记录
 */
export async function getMailboxById(db: D1Database, id: string): Promise<MailboxRecord | null> {
  const result = await db
    .prepare(
      `SELECT id, address, created_at, expires_at, ip_address, last_accessed, password_hash, forward_to, webhook_url FROM mailboxes WHERE id = ?`
    )
    .bind(id)
    .first();

  if (!result) return null;
  return mapMailboxRow(result as Record<string, unknown>);
}

/**
 * 获取邮箱信息（不含密码哈希）
 * @param db 数据库实例
 * @param address 邮箱地址
 * @returns 邮箱信息
 */
export async function getMailbox(db: D1Database, address: string): Promise<Mailbox | null> {
  const record = await getMailboxRecord(db, address);
  return record ? toPublicMailbox(record) : null;
}

/**
 * 更新邮箱设置（PIN密码、转发列表、Webhook）
 */
export async function updateMailboxSettings(
  db: D1Database,
  address: string,
  params: UpdateMailboxSettingsParams
): Promise<Mailbox | null> {
  const existing = await getMailboxRecord(db, address);
  if (!existing) return null;

  const nextPasswordHash =
    params.passwordHash === undefined ? existing.passwordHash || null : params.passwordHash;
  const nextForwardTo =
    params.forwardTo === undefined ? existing.forwardTo || [] : params.forwardTo;
  const nextWebhookUrl =
    params.webhookUrl === undefined ? existing.webhookUrl || '' : params.webhookUrl || '';

  await db
    .prepare(
      `UPDATE mailboxes SET password_hash = ?, forward_to = ?, webhook_url = ? WHERE id = ?`
    )
    .bind(nextPasswordHash, JSON.stringify(nextForwardTo), nextWebhookUrl, existing.id)
    .run();

  return {
    ...toPublicMailbox(existing),
    isProtected: Boolean(nextPasswordHash),
    forwardTo: nextForwardTo,
    webhookUrl: nextWebhookUrl,
  };
}

/**
 * 简单滑动窗口速率限制（基于 D1）
 */
export async function checkRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = getCurrentTimestamp();
  const row = await db
    .prepare(`SELECT count, window_start FROM rate_limits WHERE key = ?`)
    .bind(key)
    .first();

  if (!row || now - (row.window_start as number) >= windowSeconds) {
    await db
      .prepare(
        `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = ?`
      )
      .bind(key, now, now)
      .run();
    return { allowed: true, retryAfter: 0 };
  }

  const currentCount = row.count as number;
  const windowStart = row.window_start as number;

  if (currentCount >= limit) {
    const retryAfter = Math.max(1, windowSeconds - (now - windowStart));
    return { allowed: false, retryAfter };
  }

  await db
    .prepare(`UPDATE rate_limits SET count = count + 1 WHERE key = ?`)
    .bind(key)
    .run();
  return { allowed: true, retryAfter: 0 };
}

/**
 * 检查当前是否已超出速率限制（不增加计数）
 */
export async function getRateLimitStatus(
  db: D1Database,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = getCurrentTimestamp();
  const row = await db
    .prepare(`SELECT count, window_start FROM rate_limits WHERE key = ?`)
    .bind(key)
    .first();

  if (!row || now - (row.window_start as number) >= windowSeconds) {
    return { allowed: true, retryAfter: 0 };
  }

  const currentCount = row.count as number;
  const windowStart = row.window_start as number;
  if (currentCount >= limit) {
    return { allowed: false, retryAfter: Math.max(1, windowSeconds - (now - windowStart)) };
  }
  return { allowed: true, retryAfter: 0 };
}

/**
 * 重置速率限制记录
 */
export async function resetRateLimit(db: D1Database, key: string): Promise<void> {
  await db.prepare(`DELETE FROM rate_limits WHERE key = ?`).bind(key).run();
}

/**
 * 清理过期的速率限制记录
 */
export async function cleanupRateLimits(db: D1Database): Promise<number> {
  const cutoff = getCurrentTimestamp() - 3600;
  const result = await db
    .prepare(`DELETE FROM rate_limits WHERE window_start < ?`)
    .bind(cutoff)
    .run();
  return result.meta?.changes || 0;
}

/**
 * 获取用户的所有邮箱
 * @param db 数据库实例
 * @param ipAddress IP地址
 * @returns 邮箱列表
 */
export async function getMailboxes(db: D1Database, ipAddress: string): Promise<Mailbox[]> {
  const now = getCurrentTimestamp();
  const results = await db.prepare(`SELECT id, address, created_at, expires_at, ip_address, last_accessed FROM mailboxes WHERE ip_address = ? AND expires_at > ? ORDER BY created_at DESC`).bind(ipAddress, now).all();
  
  if (!results.results) return [];
  
  return results.results.map(result => ({
    id: result.id as string,
    address: result.address as string,
    createdAt: result.created_at as number,
    expiresAt: result.expires_at as number,
    ipAddress: result.ip_address as string,
    lastAccessed: result.last_accessed as number,
  }));
}

/**
 * 延长邮箱有效期（从当前时间起延长指定小时数）
 */
export async function extendMailbox(db: D1Database, address: string, hours = 24): Promise<Mailbox | null> {
  const now = getCurrentTimestamp();
  const normalizedAddress = address.trim().toLowerCase();
  const existing = await getMailbox(db, normalizedAddress);
  if (!existing) return null;

  const newExpiresAt = now + hours * 60 * 60;
  await db
    .prepare(`UPDATE mailboxes SET expires_at = ?, last_accessed = ? WHERE id = ?`)
    .bind(newExpiresAt, now, existing.id)
    .run();

  return {
    ...existing,
    expiresAt: newExpiresAt,
    lastAccessed: now,
  };
}

/**
 * 删除邮箱
 * @param db 数据库实例
 * @param address 邮箱地址
 */
export async function deleteMailbox(db: D1Database, address: string): Promise<void> {
  const normalizedAddress = address.trim().toLowerCase();
  const mailbox = await db.prepare(`SELECT id FROM mailboxes WHERE address = ?`).bind(normalizedAddress).first();

  if (mailbox && mailbox.id) {
    const emails = await db.prepare(`SELECT id FROM emails WHERE mailbox_id = ?`).bind(mailbox.id).all();
    if (emails.results && emails.results.length > 0) {
      for (const row of emails.results) {
        await cleanupAttachments(db, row.id as string);
      }
      await db.prepare(`DELETE FROM emails WHERE mailbox_id = ?`).bind(mailbox.id).run();
    }
  }

  await db.prepare(`DELETE FROM mailboxes WHERE address = ?`).bind(normalizedAddress).run();
}

/**
 * 清理孤立的附件（没有关联到任何邮件的附件）
 * @param db 数据库实例
 * @returns 删除的附件数量
 */
async function cleanupOrphanedAttachments(db: D1Database): Promise<number> {
  try {
    // 获取所有孤立附件的ID列表
    const orphanedAttachments = await db.prepare(`SELECT id, is_large FROM attachments a WHERE NOT EXISTS (SELECT 1 FROM emails e WHERE e.id = a.email_id)`).all();
    
    if (!orphanedAttachments.results || orphanedAttachments.results.length === 0) {
      return 0;
    }
    
    console.log(`找到 ${orphanedAttachments.results.length} 个孤立附件，准备清理...`);
    
    // 清理每个孤立附件
    for (const attachment of orphanedAttachments.results) {
      const attachmentId = attachment.id as string;
      const isLarge = !!attachment.is_large;
      
      // 如果是大型附件，先删除所有分块
      if (isLarge) {
        await db.prepare(`DELETE FROM attachment_chunks WHERE attachment_id = ?`).bind(attachmentId).run();
        console.log(`已清理孤立附件 ${attachmentId} 的所有分块`);
      }
    }
    
    // 删除所有孤立附件记录
    const result = await db.prepare(`DELETE FROM attachments WHERE NOT EXISTS (SELECT 1 FROM emails e WHERE e.id = attachments.email_id)`).run();
    
    const deletedCount = result.meta?.changes || 0;
    console.log(`已清理 ${deletedCount} 个孤立附件记录`);
    
    return deletedCount;
  } catch (error) {
    console.error('清理孤立附件时出错:', error);
    return 0;
  }
}

/**
 * 清理过期邮箱
 * @param db 数据库实例
 * @returns 删除的邮箱数量
 */
export async function cleanupExpiredMailboxes(db: D1Database): Promise<number> {
  const now = getCurrentTimestamp();
  
  // 获取过期邮箱的ID列表
  const expiredMailboxes = await db.prepare(`SELECT id FROM mailboxes WHERE expires_at <= ?`).bind(now).all();
  
  if (expiredMailboxes.results && expiredMailboxes.results.length > 0) {
    const mailboxIds = expiredMailboxes.results.map(row => row.id as string);
    
    // 记录日志
    console.log(`找到 ${mailboxIds.length} 个过期邮箱，准备清理...`);
    
    // 由于设置了外键级联删除，删除邮箱时会自动删除相关的邮件和附件
    // 但为了确保附件被正确清理，我们先获取这些邮箱中的所有邮件ID
    for (const mailboxId of mailboxIds) {
      const emails = await db.prepare(`SELECT id FROM emails WHERE mailbox_id = ?`).bind(mailboxId).all();
      
      if (emails.results && emails.results.length > 0) {
        const emailIds = emails.results.map(row => row.id as string);
        console.log(`邮箱 ${mailboxId} 中有 ${emailIds.length} 封邮件需要清理`);
        
        // 清理每封邮件的附件
        for (const emailId of emailIds) {
          await cleanupAttachments(db, emailId);
        }
      }
    }
  }
  
  // 删除过期邮箱（会级联删除邮件和附件）
  const result = await db.prepare(`DELETE FROM mailboxes WHERE expires_at <= ?`).bind(now).run();
  
  // 清理可能存在的孤立附件
  await cleanupOrphanedAttachments(db);
  
  return result.meta?.changes || 0;
}

/**
 * 清理过期邮件
 * @param db 数据库实例
 * @returns 删除的邮件数量
 */
export async function cleanupExpiredMails(db: D1Database): Promise<number> {
  const now = getCurrentTimestamp();

  // Only delete emails belonging to missing or expired mailboxes
  const expiredEmails = await db
    .prepare(
      `SELECT e.id FROM emails e WHERE NOT EXISTS (SELECT 1 FROM mailboxes m WHERE m.id = e.mailbox_id AND m.expires_at > ?)`
    )
    .bind(now)
    .all();

  if (expiredEmails.results && expiredEmails.results.length > 0) {
    const emailIds = expiredEmails.results.map(row => row.id as string);
    console.log(`找到 ${emailIds.length} 封过期邮件，准备清理...`);

    for (const emailId of emailIds) {
      await cleanupAttachments(db, emailId);
    }
  }

  const result = await db
    .prepare(
      `DELETE FROM emails WHERE NOT EXISTS (SELECT 1 FROM mailboxes m WHERE m.id = emails.mailbox_id AND m.expires_at > ?)`
    )
    .bind(now)
    .run();

  await cleanupOrphanedAttachments(db);

  return result.meta?.changes || 0;
}

/**
 * 清理已被阅读的邮件
 * @param db 数据库实例
 * @returns 删除的邮件数量
 */
export async function cleanupReadMails(db: D1Database): Promise<number> {
  // 获取已读邮件的ID列表
  const readEmails = await db.prepare(`SELECT id FROM emails WHERE is_read = 1`).all();
  
  if (readEmails.results && readEmails.results.length > 0) {
    const emailIds = readEmails.results.map(row => row.id as string);
    console.log(`找到 ${emailIds.length} 封已读邮件，准备清理...`);
    
    // 清理每封邮件的附件
    for (const emailId of emailIds) {
      await cleanupAttachments(db, emailId);
    }
  }
  
  // 删除已读邮件（会级联删除附件）
  const result = await db.prepare(`DELETE FROM emails WHERE is_read = 1`).run();
  
  // 清理可能存在的孤立附件
  await cleanupOrphanedAttachments(db);
  
  return result.meta?.changes || 0;
}

/**
 * 清理指定邮件的所有附件
 * @param db 数据库实例
 * @param emailId 邮件ID
 */
async function cleanupAttachments(db: D1Database, emailId: string): Promise<void> {
  try {
    // 获取邮件的所有附件
    const attachments = await db.prepare(`SELECT id, is_large FROM attachments WHERE email_id = ?`).bind(emailId).all();
    
    if (attachments.results && attachments.results.length > 0) {
      console.log(`邮件 ${emailId} 有 ${attachments.results.length} 个附件需要清理`);
      
      for (const attachment of attachments.results) {
        const attachmentId = attachment.id as string;
        const isLarge = !!attachment.is_large;
        
        // 如果是大型附件，先删除所有分块
        if (isLarge) {
          await db.prepare(`DELETE FROM attachment_chunks WHERE attachment_id = ?`).bind(attachmentId).run();
          console.log(`已清理附件 ${attachmentId} 的所有分块`);
        }
      }
      
      // 删除所有附件记录
      await db.prepare(`DELETE FROM attachments WHERE email_id = ?`).bind(emailId).run();
      console.log(`已清理邮件 ${emailId} 的所有附件`);
    }
  } catch (error) {
    console.error(`清理邮件 ${emailId} 的附件时出错:`, error);
  }
}

/**
 * 保存邮件
 * @param db 数据库实例
 * @param params 参数
 * @returns 保存的邮件
 */
export async function saveEmail(db: D1Database, params: SaveEmailParams): Promise<Email> {
  try {
    console.log('开始保存邮件...');
    
    const now = getCurrentTimestamp();
    const email: Email = {
      id: generateId(),
      mailboxId: params.mailboxId,
      fromAddress: params.fromAddress,
      fromName: params.fromName || '',
      toAddress: params.toAddress,
      subject: params.subject || '',
      textContent: params.textContent || '',
      htmlContent: params.htmlContent || '',
      receivedAt: now,
      hasAttachments: params.hasAttachments || false,
      isRead: false,
    };
    
    console.log('准备插入邮件:', email.id);
    
    await db.prepare(`INSERT INTO emails (id, mailbox_id, from_address, from_name, to_address, subject, text_content, html_content, received_at, has_attachments, is_read) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(email.id, email.mailboxId, email.fromAddress, email.fromName, email.toAddress, email.subject, email.textContent, email.htmlContent, email.receivedAt, email.hasAttachments ? 1 : 0, email.isRead ? 1 : 0).run();
    
    console.log('邮件保存成功:', email.id);
    
    return email;
  } catch (error) {
    console.error('保存邮件失败:', error);
    throw new Error(`保存邮件失败: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 保存附件
 * @param db 数据库实例
 * @param params 参数
 * @returns 保存的附件
 */
export async function saveAttachment(db: D1Database, params: SaveAttachmentParams): Promise<Attachment> {
  try {
    console.log('开始保存附件...');
    
    const now = getCurrentTimestamp();
    const attachmentId = generateId();
    
    // 检查附件大小，决定是否需要分块存储
    const isLarge = params.content.length > CHUNK_SIZE;
    console.log(`附件大小: ${params.content.length} 字节, 是否为大型附件: ${isLarge}`);
    
    if (isLarge) {
      // 大型附件，需要分块存储
      const contentLength = params.content.length;
      const chunksCount = Math.ceil(contentLength / CHUNK_SIZE);
      console.log(`将附件分为 ${chunksCount} 块存储`);
      
      // 创建附件记录，但不存储内容
      const attachment: Attachment = {
        id: attachmentId,
        emailId: params.emailId,
        filename: params.filename,
        mimeType: params.mimeType,
        content: '', // 大型附件不在主表存储内容
        size: params.size,
        createdAt: now,
        isLarge: true,
        chunksCount: chunksCount
      };
      
      // 插入附件记录
      await db.prepare(`INSERT INTO attachments (id, email_id, filename, mime_type, content, size, created_at, is_large, chunks_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(attachment.id, attachment.emailId, attachment.filename, attachment.mimeType, attachment.content, attachment.size, attachment.createdAt, attachment.isLarge ? 1 : 0, attachment.chunksCount).run();
      
      // 分块存储附件内容
      for (let i = 0; i < chunksCount; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, contentLength);
        const chunkContent = params.content.substring(start, end);
        const chunkId = generateId();
        
        await db.prepare(`INSERT INTO attachment_chunks (id, attachment_id, chunk_index, content) VALUES (?, ?, ?, ?)`).bind(chunkId, attachment.id, i, chunkContent).run();
        console.log(`保存附件块 ${i+1}/${chunksCount}`);
      }
      
      console.log('大型附件保存成功:', attachment.id);
      return attachment;
    } else {
      // 小型附件，直接存储
      const attachment: Attachment = {
        id: attachmentId,
        emailId: params.emailId,
        filename: params.filename,
        mimeType: params.mimeType,
        content: params.content,
        size: params.size,
        createdAt: now,
        isLarge: false,
        chunksCount: 0
      };
      
      await db.prepare(`INSERT INTO attachments (id, email_id, filename, mime_type, content, size, created_at, is_large, chunks_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(attachment.id, attachment.emailId, attachment.filename, attachment.mimeType, attachment.content, attachment.size, attachment.createdAt, attachment.isLarge ? 1 : 0, attachment.chunksCount).run();
      
      console.log('小型附件保存成功:', attachment.id);
      return attachment;
    }
  } catch (error) {
    console.error('保存附件失败:', error);
    throw new Error(`保存附件失败: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 获取邮件列表
 * @param db 数据库实例
 * @param mailboxId 邮箱ID
 * @returns 邮件列表
 */
export async function getEmails(db: D1Database, mailboxId: string): Promise<EmailListItem[]> {
  const results = await db.prepare(`SELECT id, mailbox_id, from_address, from_name, to_address, subject, SUBSTR(COALESCE(text_content, ''), 1, 500) AS text_preview, received_at, has_attachments, is_read FROM emails WHERE mailbox_id = ? ORDER BY received_at DESC`).bind(mailboxId).all();
  
  if (!results.results) return [];
  
  return results.results.map(result => ({
    id: result.id as string,
    mailboxId: result.mailbox_id as string,
    fromAddress: result.from_address as string,
    fromName: result.from_name as string,
    toAddress: result.to_address as string,
    subject: result.subject as string,
    textPreview: (result.text_preview as string) || '',
    receivedAt: result.received_at as number,
    hasAttachments: !!result.has_attachments,
    isRead: !!result.is_read,
  }));
}

/**
 * 获取邮件详情
 * @param db 数据库实例
 * @param id 邮件ID
 * @returns 邮件详情
 */
export async function getEmail(db: D1Database, id: string): Promise<Email | null> {
  const result = await db.prepare(`SELECT id, mailbox_id, from_address, from_name, to_address, subject, text_content, html_content, received_at, has_attachments, is_read FROM emails WHERE id = ?`).bind(id).first();
  
  if (!result) return null;
  
  // 标记为已读
  await db.prepare(`UPDATE emails SET is_read = 1 WHERE id = ?`).bind(id).run();
  
  return {
    id: result.id as string,
    mailboxId: result.mailbox_id as string,
    fromAddress: result.from_address as string,
    fromName: result.from_name as string,
    toAddress: result.to_address as string,
    subject: result.subject as string,
    textContent: result.text_content as string,
    htmlContent: result.html_content as string,
    receivedAt: result.received_at as number,
    hasAttachments: !!result.has_attachments,
    isRead: true,
  };
}

/**
 * 获取附件列表
 * @param db 数据库实例
 * @param emailId 邮件ID
 * @returns 附件列表
 */
export async function getAttachments(db: D1Database, emailId: string): Promise<AttachmentListItem[]> {
  const results = await db.prepare(`SELECT id, email_id, filename, mime_type, size, created_at, is_large, chunks_count FROM attachments WHERE email_id = ? ORDER BY created_at ASC`).bind(emailId).all();
  
  if (!results.results) return [];
  
  return results.results.map(result => ({
    id: result.id as string,
    emailId: result.email_id as string,
    filename: result.filename as string,
    mimeType: result.mime_type as string,
    size: result.size as number,
    createdAt: result.created_at as number,
    isLarge: !!result.is_large,
    chunksCount: result.chunks_count as number
  }));
}

/**
 * 获取附件详情
 * @param db 数据库实例
 * @param id 附件ID
 * @returns 附件详情
 */
export async function getAttachment(db: D1Database, id: string): Promise<Attachment | null> {
  const result = await db.prepare(`SELECT id, email_id, filename, mime_type, content, size, created_at, is_large, chunks_count FROM attachments WHERE id = ?`).bind(id).first();
  
  if (!result) return null;
  
  const isLarge = !!result.is_large;
  let content = result.content as string;
  
  // 如果是大型附件，需要从块表中获取内容
  if (isLarge) {
    const chunksCount = result.chunks_count as number;
    content = await getAttachmentContent(db, id, chunksCount);
  }
  
  return {
    id: result.id as string,
    emailId: result.email_id as string,
    filename: result.filename as string,
    mimeType: result.mime_type as string,
    content: content,
    size: result.size as number,
    createdAt: result.created_at as number,
    isLarge: isLarge,
    chunksCount: result.chunks_count as number
  };
}

/**
 * 获取大型附件的内容
 * @param db 数据库实例
 * @param attachmentId 附件ID
 * @param chunksCount 块数量
 * @returns 完整的附件内容
 */
async function getAttachmentContent(db: D1Database, attachmentId: string, chunksCount: number): Promise<string> {
  let content = '';
  
  // 按顺序获取所有块
  for (let i = 0; i < chunksCount; i++) {
    const chunk = await db.prepare(`SELECT content FROM attachment_chunks WHERE attachment_id = ? AND chunk_index = ?`).bind(attachmentId, i).first();
    if (chunk && chunk.content) {
      content += chunk.content as string;
    }
  }
  
  return content;
}

/**
 * 删除邮件
 * @param db 数据库实例
 * @param id 邮件ID
 */
export async function deleteEmail(db: D1Database, id: string): Promise<void> {
  // 先清理邮件的所有附件
  await cleanupAttachments(db, id);
  
  // 然后删除邮件
  await db.prepare(`DELETE FROM emails WHERE id = ?`).bind(id).run();
}