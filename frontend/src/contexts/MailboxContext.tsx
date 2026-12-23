import React, { createContext, useState, useEffect, ReactNode, useRef, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
  createRandomMailbox,
  createCustomMailbox,
  getMailbox,
  extendMailbox as extendMailboxApi,
  updateMailboxSettings as updateMailboxSettingsApi,
  deleteMailbox as deleteMailboxApi,
  getMailboxFromLocalStorage,
  saveMailboxToLocalStorage,
  removeMailboxFromLocalStorage,
  getRecentMailboxesFromLocalStorage,
  saveRecentMailboxToLocalStorage,
  removeRecentMailboxFromLocalStorage,
  getEmails,
} from '../utils/api';
import { extractOtpCode, playNotificationSound } from '../utils/otp';
import { useTranslation } from 'react-i18next';
import { DEFAULT_AUTO_REFRESH, AUTO_REFRESH_INTERVAL } from '../config';

const SOUND_STORAGE_KEY = 'zmail_sound_enabled';
const DESKTOP_NOTIF_KEY = 'zmail_desktop_notif_enabled';

interface EmailCache {
  [emailId: string]: {
    email: Email;
    attachments: any[];
    timestamp: number;
  };
}

interface MailboxContextType {
  mailbox: Mailbox | null;
  setMailbox: (mailbox: Mailbox) => void;
  recentMailboxes: Mailbox[];
  switchToMailbox: (address: string, password?: string) => Promise<boolean>;
  removeRecentMailbox: (address: string) => void;
  extendCurrentMailbox: () => Promise<boolean>;
  updateCurrentMailboxSettings: (settings: {
    password?: string;
    removePassword?: boolean;
    forwardTo?: string[];
    webhookUrl?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  lockedAddress: string | null;
  setLockedAddress: (address: string | null) => void;
  unlockMailbox: (address: string, password: string) => Promise<{ success: boolean; rateLimited?: boolean; retryAfter?: number }>;
  isLoading: boolean;
  emails: Email[];
  unreadCount: number;
  setEmails: React.Dispatch<React.SetStateAction<Email[]>>;
  selectedEmail: string | null;
  setSelectedEmail: (id: string | null) => void;
  isEmailsLoading: boolean;
  setIsEmailsLoading: (loading: boolean) => void;
  autoRefresh: boolean;
  setAutoRefresh: (autoRefresh: boolean) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  desktopNotifEnabled: boolean;
  toggleDesktopNotifications: () => Promise<void>;
  createNewMailbox: () => Promise<void>;
  deleteMailbox: () => Promise<void>;
  refreshEmails: () => Promise<void>;
  emailCache: EmailCache;
  addToEmailCache: (emailId: string, email: Email, attachments: any[]) => void;
  removeEmail: (emailId: string) => void;
  markEmailAsRead: (emailId: string) => void;
  clearEmailCache: () => void;
  handleMailboxNotFound: () => Promise<void>;
  showToastSuccess: (msg: string) => void;
  showToastError: (msg: string) => void;
  errorMessage: string | null;
  successMessage: string | null;
}

export const MailboxContext = createContext<MailboxContextType>({
  mailbox: null,
  setMailbox: () => {},
  recentMailboxes: [],
  switchToMailbox: async () => false,
  removeRecentMailbox: () => {},
  extendCurrentMailbox: async () => false,
  updateCurrentMailboxSettings: async () => ({ success: false }),
  lockedAddress: null,
  setLockedAddress: () => {},
  unlockMailbox: async () => ({ success: false }),
  isLoading: false,
  emails: [],
  unreadCount: 0,
  setEmails: () => {},
  selectedEmail: null,
  setSelectedEmail: () => {},
  isEmailsLoading: false,
  setIsEmailsLoading: () => {},
  autoRefresh: DEFAULT_AUTO_REFRESH,
  setAutoRefresh: () => {},
  soundEnabled: true,
  setSoundEnabled: () => {},
  desktopNotifEnabled: false,
  toggleDesktopNotifications: async () => {},
  createNewMailbox: async () => {},
  deleteMailbox: async () => {},
  refreshEmails: async () => {},
  emailCache: {},
  addToEmailCache: () => {},
  removeEmail: () => {},
  markEmailAsRead: () => {},
  clearEmailCache: () => {},
  handleMailboxNotFound: async () => {},
  showToastSuccess: () => {},
  showToastError: () => {},
  errorMessage: null,
  successMessage: null,
});

interface MailboxProviderProps {
  children: ReactNode;
}

const extractUrlMailboxAddress = (pathname: string, search: string): string | null => {
  const pathMatch = pathname.match(/^\/(?:m|mailbox)\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    try {
      return decodeURIComponent(pathMatch[1]).split('@')[0].trim().toLowerCase();
    } catch {
      return pathMatch[1].split('@')[0].trim().toLowerCase();
    }
  }
  const params = new URLSearchParams(search);
  const paramMailbox = params.get('mailbox') || params.get('m');
  if (paramMailbox && paramMailbox.trim()) {
    return paramMailbox.split('@')[0].trim().toLowerCase();
  }
  return null;
};

export const MailboxProvider: React.FC<MailboxProviderProps> = ({ children }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [recentMailboxes, setRecentMailboxes] = useState<Mailbox[]>(() =>
    getRecentMailboxesFromLocalStorage()
  );
  const [lockedAddress, setLockedAddress] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [emails, setEmails] = useState<Email[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [isEmailsLoading, setIsEmailsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(DEFAULT_AUTO_REFRESH);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [desktopNotifEnabled, setDesktopNotifEnabledState] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        localStorage.getItem(DESKTOP_NOTIF_KEY) === 'true'
      );
    } catch {
      return false;
    }
  });
  const [emailCache, setEmailCache] = useState<EmailCache>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const errorTimeoutRef = useRef<number | null>(null);
  const successTimeoutRef = useRef<number | null>(null);
  const isEmailsLoadingRef = useRef(false);
  const mailboxRef = useRef<Mailbox | null>(null);
  const knownEmailIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedEmailsRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  const desktopNotifRef = useRef(desktopNotifEnabled);

  useEffect(() => {
    mailboxRef.current = mailbox;
  }, [mailbox]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    desktopNotifRef.current = desktopNotifEnabled;
  }, [desktopNotifEnabled]);

  useEffect(() => {
    return () => {
      if (errorTimeoutRef.current) window.clearTimeout(errorTimeoutRef.current);
      if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
    };
  }, []);

  const showToastError = useCallback((msg: string) => {
    setSuccessMessage(null);
    setErrorMessage(msg);
    if (errorTimeoutRef.current) window.clearTimeout(errorTimeoutRef.current);
    errorTimeoutRef.current = window.setTimeout(() => setErrorMessage(null), 3500);
  }, []);

  const showToastSuccess = useCallback((msg: string) => {
    setErrorMessage(null);
    setSuccessMessage(msg);
    if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
    successTimeoutRef.current = window.setTimeout(() => setSuccessMessage(null), 3000);
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setSoundEnabledState(enabled);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleDesktopNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      showToastError(t('email.desktopNotifUnsupported'));
      return;
    }

    if (desktopNotifRef.current) {
      setDesktopNotifEnabledState(false);
      try {
        localStorage.setItem(DESKTOP_NOTIF_KEY, 'false');
      } catch {
        // Ignore
      }
      return;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }

    if (permission === 'granted') {
      setDesktopNotifEnabledState(true);
      try {
        localStorage.setItem(DESKTOP_NOTIF_KEY, 'true');
      } catch {
        // Ignore
      }
      showToastSuccess(t('email.desktopNotifOn'));
    } else {
      setDesktopNotifEnabledState(false);
      showToastError(t('email.desktopNotifDenied'));
    }
  }, [showToastError, showToastSuccess, t]);

  const activateMailbox = useCallback((nextMailbox: Mailbox) => {
    if (mailboxRef.current?.address !== nextMailbox.address) {
      setEmails([]);
      setSelectedEmail(null);
      setEmailCache({});
      knownEmailIdsRef.current = new Set();
      hasLoadedEmailsRef.current = false;
    }
    setLockedAddress(null);
    setMailbox(nextMailbox);
    saveMailboxToLocalStorage(nextMailbox);
    setRecentMailboxes(saveRecentMailboxToLocalStorage(nextMailbox));
  }, []);

  const clearEmailCache = useCallback(() => {
    setEmailCache({});
    try {
      const mailboxAddress = mailboxRef.current?.address;
      if (mailboxAddress) {
        localStorage.removeItem(`emailCache_${mailboxAddress}`);
      }
    } catch (error) {
      console.error('Error clearing email cache from localStorage:', error);
    }
  }, []);

  const createNewMailbox = useCallback(async () => {
    try {
      setErrorMessage(null);
      setSuccessMessage(null);
      setIsLoading(true);

      const result = await createRandomMailbox();

      if (result.success && result.mailbox) {
        activateMailbox(result.mailbox);
      } else if ('rateLimited' in result && result.rateLimited) {
        showToastError(t('mailbox.rateLimited', { seconds: result.retryAfter || 60 }));
      } else {
        showToastError(t('mailbox.createFailed'));
      }
    } catch (error) {
      console.error('createNewMailbox error:', error);
      showToastError(t('mailbox.createFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [activateMailbox, showToastError, t]);

  // Initial load: check URL mailbox first, then localStorage, otherwise create random
  useEffect(() => {
    const initMailbox = async () => {
      const urlAddress = extractUrlMailboxAddress(location.pathname, location.search);

      if (urlAddress) {
        setIsLoading(true);
        const existing = await getMailbox(urlAddress);
        if (existing.success && existing.mailbox) {
          activateMailbox(existing.mailbox);
          setIsLoading(false);
          return;
        }
        if (existing.requiresPassword) {
          setLockedAddress(urlAddress);
          setIsLoading(false);
          return;
        }
        const created = await createCustomMailbox(urlAddress, 24, true);
        if (created.success && created.mailbox) {
          activateMailbox(created.mailbox);
          setIsLoading(false);
          return;
        }
        if (created.requiresPassword) {
          setLockedAddress(urlAddress);
          setIsLoading(false);
          return;
        }
      }

      const savedMailbox = getMailboxFromLocalStorage();
      if (savedMailbox) {
        activateMailbox(savedMailbox);
        setIsLoading(false);
      } else {
        await createNewMailbox();
      }
    };

    initMailbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchToMailbox = useCallback(
    async (address: string, password?: string): Promise<boolean> => {
      const normalized = address.split('@')[0].trim().toLowerCase();
      if (!normalized) return false;

      const existing = await getMailbox(normalized, password);
      if (existing.success && existing.mailbox) {
        activateMailbox(existing.mailbox);
        showToastSuccess(t('mailbox.openExistingSuccess'));
        return true;
      }

      if (existing.requiresPassword) {
        setLockedAddress(normalized);
        return false;
      }

      setRecentMailboxes(removeRecentMailboxFromLocalStorage(normalized));
      showToastError(t('mailbox.notFound'));
      return false;
    },
    [activateMailbox, showToastError, showToastSuccess, t]
  );

  const unlockMailbox = useCallback(
    async (
      address: string,
      password: string
    ): Promise<{ success: boolean; rateLimited?: boolean; retryAfter?: number }> => {
      const normalized = address.split('@')[0].trim().toLowerCase();
      const result = await getMailbox(normalized, password);
      if (result.success && result.mailbox) {
        activateMailbox(result.mailbox);
        showToastSuccess(t('mailbox.openExistingSuccess'));
        return { success: true };
      }
      if ('rateLimited' in result && result.rateLimited) {
        return { success: false, rateLimited: true, retryAfter: result.retryAfter || 60 };
      }
      return { success: false };
    },
    [activateMailbox, showToastSuccess, t]
  );

  const removeRecentMailbox = useCallback((address: string) => {
    setRecentMailboxes(removeRecentMailboxFromLocalStorage(address));
  }, []);

  const extendCurrentMailbox = useCallback(async (): Promise<boolean> => {
    const current = mailboxRef.current;
    if (!current) return false;

    const result = await extendMailboxApi(current.address);
    if (result.success && result.mailbox) {
      setMailbox(result.mailbox);
      saveMailboxToLocalStorage(result.mailbox);
      setRecentMailboxes(saveRecentMailboxToLocalStorage(result.mailbox));
      showToastSuccess(t('mailbox.extendSuccess'));
      return true;
    }

    if ('rateLimited' in result && result.rateLimited) {
      showToastError(t('mailbox.rateLimited', { seconds: result.retryAfter || 60 }));
      return false;
    }

    if ('requiresPassword' in result && result.requiresPassword) {
      setLockedAddress(current.address);
      return false;
    }

    showToastError(t('mailbox.extendFailed'));
    return false;
  }, [showToastError, showToastSuccess, t]);

  const updateCurrentMailboxSettings = useCallback(
    async (settings: {
      password?: string;
      removePassword?: boolean;
      forwardTo?: string[];
      webhookUrl?: string;
    }): Promise<{ success: boolean; error?: string }> => {
      const current = mailboxRef.current;
      if (!current) return { success: false, error: t('mailbox.notFound') };

      const result = await updateMailboxSettingsApi(current.address, settings);
      if (result.success && result.mailbox) {
        setMailbox(result.mailbox);
        saveMailboxToLocalStorage(result.mailbox);
        setRecentMailboxes(saveRecentMailboxToLocalStorage(result.mailbox));
        showToastSuccess(t('mailbox.settingsSaved'));
        return { success: true };
      }

      if ('rateLimited' in result && result.rateLimited) {
        const msg = t('mailbox.rateLimited', { seconds: result.retryAfter || 60 });
        showToastError(msg);
        return { success: false, error: msg };
      }

      if ('requiresPassword' in result && result.requiresPassword) {
        setLockedAddress(current.address);
        return { success: false, error: t('mailbox.wrongPassword') };
      }

      const msg =
        typeof result.error === 'string' && result.error
          ? result.error
          : t('mailbox.settingsFailed');
      showToastError(msg);
      return { success: false, error: msg };
    },
    [showToastError, showToastSuccess, t]
  );

  const handleMailboxNotFound = useCallback(async () => {
    const expiredAddress = mailboxRef.current?.address;
    setErrorMessage(null);
    setSuccessMessage(t('mailbox.creatingNew'));

    clearEmailCache();
    setMailbox(null);
    setEmails([]);
    setSelectedEmail(null);
    removeMailboxFromLocalStorage();
    if (expiredAddress) {
      setRecentMailboxes(removeRecentMailboxFromLocalStorage(expiredAddress));
    }

    const result = await createRandomMailbox();
    if (result.success && result.mailbox) {
      activateMailbox(result.mailbox);
      setSuccessMessage(null);
    } else {
      setSuccessMessage(null);
      showToastError(t('mailbox.createFailed'));
    }
  }, [activateMailbox, clearEmailCache, showToastError, t]);

  const deleteMailbox = useCallback(async () => {
    const currentAddress = mailboxRef.current?.address;
    clearEmailCache();
    setMailbox(null);
    setEmails([]);
    setSelectedEmail(null);
    removeMailboxFromLocalStorage();

    if (currentAddress) {
      setRecentMailboxes(removeRecentMailboxFromLocalStorage(currentAddress));
      await deleteMailboxApi(currentAddress);
      showToastSuccess(t('mailbox.deleteSuccess'));
    }
    await createNewMailbox();
  }, [clearEmailCache, createNewMailbox, showToastSuccess, t]);

  const refreshEmails = useCallback(async () => {
    const currentMailbox = mailboxRef.current;
    if (!currentMailbox || isEmailsLoadingRef.current) return;

    isEmailsLoadingRef.current = true;
    setIsEmailsLoading(true);

    try {
      const result = await getEmails(currentMailbox.address);

      if (result.success) {
        const nextEmails = result.emails;
        if (hasLoadedEmailsRef.current) {
          const newEmails = nextEmails.filter(item => !knownEmailIdsRef.current.has(item.id));
          if (newEmails.length > 0) {
            if (soundEnabledRef.current) {
              playNotificationSound();
            }
            if (
              desktopNotifRef.current &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              const latest = newEmails[0];
              const otp = extractOtpCode(latest.subject, latest.textPreview);
              const bodyText = otp
                ? `${latest.subject || t('email.noSubject')} (OTP: ${otp})`
                : latest.subject || t('email.noSubject');
              try {
                const notif = new Notification(
                  t('email.newEmailNotification', {
                    from: latest.fromName || latest.fromAddress,
                  }),
                  {
                    body: bodyText,
                    icon: '/icon-192x192.png',
                  }
                );
                notif.onclick = () => {
                  window.focus();
                  setSelectedEmail(latest.id);
                  notif.close();
                };
              } catch {
                // Ignore Notification errors on restricted contexts
              }
            }
          }
        }
        knownEmailIdsRef.current = new Set(nextEmails.map(item => item.id));
        hasLoadedEmailsRef.current = true;
        setEmails(nextEmails);
      } else if ('requiresPassword' in result && result.requiresPassword) {
        setLockedAddress(currentMailbox.address);
      } else if (result.notFound) {
        try {
          await handleMailboxNotFound();
        } catch {
          setMailbox(null);
          setEmails([]);
          setSelectedEmail(null);
          removeMailboxFromLocalStorage();
          clearEmailCache();
        }
      }
    } catch (error) {
      console.error('Error refreshing emails:', error);
    } finally {
      isEmailsLoadingRef.current = false;
      setIsEmailsLoading(false);
    }
  }, [clearEmailCache, handleMailboxNotFound, t]);

  useEffect(() => {
    if (!mailbox) return;

    refreshEmails();

    let intervalId: number | undefined;
    if (autoRefresh) {
      intervalId = window.setInterval(refreshEmails, AUTO_REFRESH_INTERVAL);
    }

    return () => {
      if (intervalId) {
        window.clearInterval(intervalId);
      }
    };
  }, [mailbox, autoRefresh, refreshEmails]);

  const addToEmailCache = useCallback((emailId: string, email: Email, attachments: any[]) => {
    setEmailCache(prev => {
      const updatedCache: EmailCache = {
        ...prev,
        [emailId]: {
          email,
          attachments,
          timestamp: Date.now(),
        },
      };

      try {
        const mailboxAddress = mailboxRef.current?.address;
        if (mailboxAddress) {
          localStorage.setItem(`emailCache_${mailboxAddress}`, JSON.stringify(updatedCache));
        }
      } catch (error) {
        console.error('Error saving email cache to localStorage:', error);
      }

      return updatedCache;
    });
  }, []);

  const removeEmail = useCallback((emailId: string) => {
    setEmails(prev => prev.filter(item => item.id !== emailId));
    setSelectedEmail(prev => (prev === emailId ? null : prev));
    knownEmailIdsRef.current.delete(emailId);
    setEmailCache(prev => {
      if (!(emailId in prev)) return prev;
      const updatedCache = { ...prev };
      delete updatedCache[emailId];

      try {
        const mailboxAddress = mailboxRef.current?.address;
        if (mailboxAddress) {
          localStorage.setItem(`emailCache_${mailboxAddress}`, JSON.stringify(updatedCache));
        }
      } catch (error) {
        console.error('Error updating email cache in localStorage:', error);
      }

      return updatedCache;
    });
  }, []);

  const markEmailAsRead = useCallback((emailId: string) => {
    setEmails(prev =>
      prev.map(item => (item.id === emailId ? { ...item, isRead: true } : item))
    );
  }, []);

  useEffect(() => {
    if (!mailbox) {
      setEmailCache({});
      return;
    }

    try {
      const cachedData = localStorage.getItem(`emailCache_${mailbox.address}`);
      if (cachedData) {
        setEmailCache(JSON.parse(cachedData));
      } else {
        setEmailCache({});
      }
    } catch (error) {
      console.error('Error loading email cache from localStorage:', error);
      setEmailCache({});
    }
  }, [mailbox]);

  const unreadCount = useMemo(
    () => emails.filter(item => !item.isRead).length,
    [emails]
  );

  return (
    <MailboxContext.Provider
      value={{
        mailbox,
        setMailbox: activateMailbox,
        recentMailboxes,
        switchToMailbox,
        removeRecentMailbox,
        extendCurrentMailbox,
        updateCurrentMailboxSettings,
        lockedAddress,
        setLockedAddress,
        unlockMailbox,
        isLoading,
        emails,
        unreadCount,
        setEmails,
        selectedEmail,
        setSelectedEmail,
        isEmailsLoading,
        setIsEmailsLoading,
        autoRefresh,
        setAutoRefresh,
        soundEnabled,
        setSoundEnabled,
        desktopNotifEnabled,
        toggleDesktopNotifications,
        createNewMailbox,
        deleteMailbox,
        refreshEmails,
        emailCache,
        addToEmailCache,
        removeEmail,
        markEmailAsRead,
        clearEmailCache,
        handleMailboxNotFound,
        showToastSuccess,
        showToastError,
        errorMessage,
        successMessage,
      }}
    >
      {(errorMessage || successMessage) && (
        <div
          className="fixed top-4 right-4 z-50 p-3 rounded-md shadow-lg max-w-md text-sm font-medium"
          style={{
            backgroundColor: errorMessage ? '#FEE2E2' : '#ECFDF5',
            color: errorMessage ? '#991B1B' : '#065F46',
          }}
        >
          {errorMessage || successMessage}
        </div>
      )}
      {children}
    </MailboxContext.Provider>
  );
};
