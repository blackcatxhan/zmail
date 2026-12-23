import { API_BASE_URL } from '../config';

const apiUrl = (path: string) => `${API_BASE_URL}${path}`;
const RECENT_MAILBOXES_KEY = 'zmail_recent_mailboxes';
const MAX_RECENT_MAILBOXES = 10;

const safeParseJson = async (response: Response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const passwordStorageKey = (address: string) =>
  `zmail_pwd_${address.split('@')[0].trim().toLowerCase()}`;

export const getMailboxPassword = (address: string): string => {
  if (!address) return '';
  try {
    return sessionStorage.getItem(passwordStorageKey(address)) || '';
  } catch {
    return '';
  }
};

export const saveMailboxPassword = (address: string, password: string): void => {
  if (!address) return;
  try {
    if (password) {
      sessionStorage.setItem(passwordStorageKey(address), password);
    } else {
      sessionStorage.removeItem(passwordStorageKey(address));
    }
  } catch {
    // Ignore storage errors
  }
};

export const clearMailboxPassword = (address: string): void => {
  if (!address) return;
  try {
    sessionStorage.removeItem(passwordStorageKey(address));
  } catch {
    // Ignore storage errors
  }
};

export const buildAuthHeaders = (
  address?: string,
  overridePassword?: string
): Record<string, string> => {
  const pwd = overridePassword ?? (address ? getMailboxPassword(address) : '');
  const headers: Record<string, string> = {};
  if (pwd) {
    headers['X-Mailbox-Password'] = pwd;
  }
  return headers;
};

export const createRandomMailbox = async (expiresInHours = 24) => {
  try {
    const response = await fetch(apiUrl('/api/mailboxes'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresInHours }),
    });

    const data = await safeParseJson(response);

    if (response.status === 429) {
      return {
        success: false,
        rateLimited: true,
        retryAfter: data?.retryAfter || 60,
        error: data?.error || 'Too many requests',
      };
    }

    if (!response.ok) {
      throw new Error(data?.error || 'Failed to create mailbox');
    }

    if (data?.success) {
      return { success: true, mailbox: data.mailbox as Mailbox, existed: false };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    return { success: false, error };
  }
};

export const createCustomMailbox = async (
  address: string,
  expiresInHours = 24,
  openIfExists = true,
  password?: string
) => {
  try {
    const trimmed = address.trim().toLowerCase();
    if (!trimmed) {
      return { success: false, error: 'Invalid address' };
    }

    const effectivePassword = password ?? getMailboxPassword(trimmed);

    const response = await fetch(apiUrl('/api/mailboxes'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(trimmed, effectivePassword || undefined),
      },
      body: JSON.stringify({
        address: trimmed,
        expiresInHours,
        openIfExists,
        ...(effectivePassword ? { password: effectivePassword } : {}),
      }),
    });

    const data = await safeParseJson(response);

    if (response.status === 401 && data?.requiresPassword) {
      return {
        success: false,
        requiresPassword: true,
        error: data.error || 'Password required',
      };
    }

    if (response.status === 429) {
      return {
        success: false,
        rateLimited: true,
        retryAfter: data?.retryAfter || 60,
        error: data?.error || 'Too many requests',
      };
    }

    if (!response.ok) {
      if (response.status === 400) {
        const errText = String(data?.error || '').toLowerCase();
        const isAlreadyExists = errText.includes('already exists') || errText.includes('已存在');

        if (openIfExists && isAlreadyExists) {
          const existing = await getMailbox(trimmed, effectivePassword || undefined);
          if (existing.success && existing.mailbox) {
            return { success: true, mailbox: existing.mailbox, existed: true };
          }
          if (existing.requiresPassword) {
            return { success: false, requiresPassword: true, error: 'Password required' };
          }
        }

        return { success: false, error: data?.error || 'Address already exists' };
      }
      throw new Error(data?.error || 'Failed to create mailbox');
    }

    if (data?.success) {
      if (effectivePassword) {
        saveMailboxPassword(trimmed, effectivePassword);
      }
      return {
        success: true,
        mailbox: data.mailbox as Mailbox,
        existed: Boolean(data.existed),
      };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    console.error('Error creating custom mailbox:', error);
    return { success: false, error };
  }
};

export const getMailbox = async (address: string, password?: string) => {
  try {
    const normalized = address.trim().toLowerCase();
    const response = await fetch(apiUrl(`/api/mailboxes/${encodeURIComponent(normalized)}`), {
      headers: buildAuthHeaders(normalized, password),
    });

    const data = await safeParseJson(response);

    if (response.status === 429) {
      return {
        success: false,
        rateLimited: true,
        retryAfter: data?.retryAfter || 60,
        error: data?.error || 'Too many requests',
      };
    }

    if (response.status === 401 && data?.requiresPassword) {
      return { success: false, requiresPassword: true, error: 'Password required' };
    }

    if (!response.ok) {
      if (response.status === 404) {
        return { success: false, error: 'Mailbox not found' };
      }
      throw new Error('Failed to fetch mailbox');
    }

    if (data?.success) {
      if (password) {
        saveMailboxPassword(normalized, password);
      }
      return { success: true, mailbox: data.mailbox as Mailbox };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    console.error('Error fetching mailbox:', error);
    return { success: false, error };
  }
};

export const extendMailbox = async (address: string) => {
  try {
    const normalized = address.trim().toLowerCase();
    const response = await fetch(
      apiUrl(`/api/mailboxes/${encodeURIComponent(normalized)}/extend`),
      {
        method: 'POST',
        headers: buildAuthHeaders(normalized),
      }
    );

    const data = await safeParseJson(response);

    if (response.status === 429) {
      return {
        success: false,
        rateLimited: true,
        retryAfter: data?.retryAfter || 60,
        error: data?.error || 'Too many requests',
      };
    }

    if (response.status === 401 && data?.requiresPassword) {
      return { success: false, requiresPassword: true, error: 'Password required' };
    }

    if (!response.ok) {
      throw new Error(data?.error || 'Failed to extend mailbox');
    }

    if (data?.success && data.mailbox) {
      return { success: true, mailbox: data.mailbox as Mailbox };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    console.error('Error extending mailbox:', error);
    return { success: false, error };
  }
};

export const updateMailboxSettings = async (
  address: string,
  settings: {
    password?: string;
    removePassword?: boolean;
    forwardTo?: string[];
    webhookUrl?: string;
  }
) => {
  try {
    const normalized = address.trim().toLowerCase();
    const response = await fetch(
      apiUrl(`/api/mailboxes/${encodeURIComponent(normalized)}/settings`),
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(normalized),
        },
        body: JSON.stringify(settings),
      }
    );

    const data = await safeParseJson(response);

    if (response.status === 429) {
      return {
        success: false,
        rateLimited: true,
        retryAfter: data?.retryAfter || 60,
        error: data?.error || 'Too many requests',
      };
    }

    if (response.status === 401 && data?.requiresPassword) {
      return { success: false, requiresPassword: true, error: 'Password required' };
    }

    if (!response.ok) {
      return { success: false, error: data?.error || 'Failed to update settings' };
    }

    if (data?.success && data.mailbox) {
      if (settings.removePassword) {
        clearMailboxPassword(normalized);
      } else if (settings.password && settings.password.trim()) {
        saveMailboxPassword(normalized, settings.password.trim());
      }
      return { success: true, mailbox: data.mailbox as Mailbox };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    console.error('Error updating mailbox settings:', error);
    return { success: false, error };
  }
};

export const getEmails = async (address: string) => {
  try {
    if (!address) {
      return { success: false, error: 'Address is empty', emails: [] };
    }

    const response = await fetch(
      apiUrl(`/api/mailboxes/${encodeURIComponent(address)}/emails`),
      { headers: buildAuthHeaders(address) }
    );

    if (response.status === 401) {
      return {
        success: false,
        requiresPassword: true,
        error: 'Password required',
        emails: [],
      };
    }

    if (response.status === 404) {
      return { success: false, error: 'Mailbox not found', notFound: true, emails: [] };
    }

    if (!response.ok) {
      throw new Error(`Failed to fetch emails: ${response.status}`);
    }

    const data = await safeParseJson(response);

    if (data?.success) {
      return { success: true, emails: data.emails as Email[] };
    }
    if (data?.error && (data.error.includes('邮箱不存在') || data.error.includes('Mailbox not found'))) {
      return { success: false, error: data.error, notFound: true, emails: [] };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    return { success: false, error, emails: [] };
  }
};

export const deleteMailbox = async (address: string) => {
  try {
    const response = await fetch(apiUrl(`/api/mailboxes/${encodeURIComponent(address)}`), {
      method: 'DELETE',
      headers: buildAuthHeaders(address),
    });

    if (!response.ok) {
      throw new Error('Failed to delete mailbox');
    }

    const data = await safeParseJson(response);
    if (data?.success) {
      clearMailboxPassword(address);
      return { success: true };
    }
    throw new Error(data?.error || 'Unknown error');
  } catch (error) {
    console.error('Error deleting mailbox:', error);
    return { success: false, error };
  }
};

export const saveMailboxToLocalStorage = (mailbox: Mailbox) => {
  localStorage.setItem(
    'tempMailbox',
    JSON.stringify({
      ...mailbox,
      savedAt: Date.now() / 1000,
    })
  );
};

export const getMailboxFromLocalStorage = (): Mailbox | null => {
  const savedMailbox = localStorage.getItem('tempMailbox');
  if (!savedMailbox) return null;

  try {
    const mailbox = JSON.parse(savedMailbox) as Mailbox & { savedAt: number };
    const now = Date.now() / 1000;

    if (mailbox.expiresAt < now) {
      localStorage.removeItem('tempMailbox');
      return null;
    }

    return mailbox;
  } catch {
    localStorage.removeItem('tempMailbox');
    return null;
  }
};

export const removeMailboxFromLocalStorage = () => {
  localStorage.removeItem('tempMailbox');
};

export const getRecentMailboxesFromLocalStorage = (): Mailbox[] => {
  const raw = localStorage.getItem(RECENT_MAILBOXES_KEY);
  if (!raw) return [];

  try {
    const list = JSON.parse(raw) as Mailbox[];
    if (!Array.isArray(list)) return [];
    const now = Date.now() / 1000;
    const valid = list.filter(item => item && item.address && item.expiresAt > now);
    if (valid.length !== list.length) {
      localStorage.setItem(RECENT_MAILBOXES_KEY, JSON.stringify(valid));
    }
    return valid;
  } catch {
    localStorage.removeItem(RECENT_MAILBOXES_KEY);
    return [];
  }
};

export const saveRecentMailboxToLocalStorage = (mailbox: Mailbox): Mailbox[] => {
  const existing = getRecentMailboxesFromLocalStorage();
  const filtered = existing.filter(
    item => item.address.toLowerCase() !== mailbox.address.toLowerCase()
  );
  const updated = [mailbox, ...filtered].slice(0, MAX_RECENT_MAILBOXES);
  try {
    localStorage.setItem(RECENT_MAILBOXES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
};

export const removeRecentMailboxFromLocalStorage = (address: string): Mailbox[] => {
  const existing = getRecentMailboxesFromLocalStorage();
  const updated = existing.filter(
    item => item.address.toLowerCase() !== address.toLowerCase()
  );
  try {
    localStorage.setItem(RECENT_MAILBOXES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
};
