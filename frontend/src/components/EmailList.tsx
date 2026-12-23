import React, { useContext, useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MailboxContext } from '../contexts/MailboxContext';
import EmailDetail from './EmailDetail';
import { extractOtpCode } from '../utils/otp';

interface EmailListProps {
  emails: Email[];
  selectedEmailId: string | null;
  onSelectEmail: (id: string | null) => void;
  isLoading: boolean;
  onOpenShortcuts?: () => void;
}

const EmailList: React.FC<EmailListProps> = ({
  emails,
  selectedEmailId,
  onSelectEmail,
  isLoading,
  onOpenShortcuts,
}) => {
  const { t, i18n } = useTranslation();
  const {
    autoRefresh,
    setAutoRefresh,
    soundEnabled,
    setSoundEnabled,
    desktopNotifEnabled,
    toggleDesktopNotifications,
    refreshEmails,
    extendCurrentMailbox,
    mailbox,
    unreadCount,
  } = useContext(MailboxContext);

  const locale = i18n.resolvedLanguage || i18n.language || 'vi';
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedOtpId, setCopiedOtpId] = useState<string | null>(null);
  const [isExtending, setIsExtending] = useState(false);
  const [nowSeconds, setNowSeconds] = useState(() => Math.floor(Date.now() / 1000));

  // Keep countdown timer fresh every 30 seconds
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSeconds(Math.floor(Date.now() / 1000));
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const filteredEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return emails;
    return emails.filter(email => {
      return (
        (email.subject || '').toLowerCase().includes(q) ||
        (email.fromName || '').toLowerCase().includes(q) ||
        (email.fromAddress || '').toLowerCase().includes(q) ||
        (email.textPreview || '').toLowerCase().includes(q)
      );
    });
  }, [emails, searchQuery]);

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp * 1000);
    return new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  };

  const formatFullDate = (timestamp: number) => {
    const date = new Date(timestamp * 1000);
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  };

  const calculateTimeLeft = (expiresAt: number) => {
    if (!expiresAt) return '';
    const timeLeftSeconds = expiresAt - nowSeconds;

    if (timeLeftSeconds <= 0) {
      return t('mailbox.expired');
    }

    const hours = Math.floor(timeLeftSeconds / 3600);
    const minutes = Math.floor((timeLeftSeconds % 3600) / 60);

    if (hours > 0) {
      return t('mailbox.expiresInTime', { hours, minutes });
    }
    return t('mailbox.expiresInMinutes', { minutes });
  };

  const handleExtend = async () => {
    setIsExtending(true);
    await extendCurrentMailbox();
    setNowSeconds(Math.floor(Date.now() / 1000));
    setIsExtending(false);
  };

  const handleCopyOtp = (e: React.MouseEvent, emailId: string, code: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(code).then(() => {
      setCopiedOtpId(emailId);
      window.setTimeout(() => {
        setCopiedOtpId(prev => (prev === emailId ? null : prev));
      }, 2000);
    });
  };

  if (isLoading && emails.length === 0) {
    return (
      <div className="border rounded-lg p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">{t('email.inbox')}</h2>
        </div>
        <div className="flex justify-center items-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="border rounded-lg bg-card text-card-foreground">
      <div className="flex justify-between items-center p-4 border-b gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">{t('email.inbox')}</h2>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-primary text-primary-foreground">
              {t('email.unreadCount', { count: unreadCount })}
            </span>
          )}
        </div>
        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={() => refreshEmails()}
            className="p-1.5 rounded-md hover:bg-muted"
            title={t('email.refresh')}
            aria-label={t('email.refresh')}
          >
            <i className={`fas fa-sync-alt text-sm ${isLoading ? 'fa-spin' : ''}`}></i>
          </button>
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`p-1.5 rounded-md hover:bg-muted ${
              autoRefresh ? 'text-primary' : 'text-muted-foreground'
            }`}
            title={autoRefresh ? t('email.autoRefreshOn') : t('email.autoRefreshOff')}
            aria-label={autoRefresh ? t('email.autoRefreshOn') : t('email.autoRefreshOff')}
          >
            <i className="fas fa-clock text-sm"></i>
          </button>
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`p-1.5 rounded-md hover:bg-muted ${
              soundEnabled ? 'text-primary' : 'text-muted-foreground'
            }`}
            title={soundEnabled ? t('email.soundOn') : t('email.soundOff')}
            aria-label={soundEnabled ? t('email.soundOn') : t('email.soundOff')}
          >
            <i className={`fas ${soundEnabled ? 'fa-volume-up' : 'fa-volume-mute'} text-sm`}></i>
          </button>
          <button
            type="button"
            onClick={() => toggleDesktopNotifications()}
            className={`p-1.5 rounded-md hover:bg-muted ${
              desktopNotifEnabled ? 'text-primary' : 'text-muted-foreground'
            }`}
            title={desktopNotifEnabled ? t('email.desktopNotifOn') : t('email.desktopNotifOff')}
            aria-label={desktopNotifEnabled ? t('email.desktopNotifOn') : t('email.desktopNotifOff')}
          >
            <i className={`fas ${desktopNotifEnabled ? 'fa-bell' : 'fa-bell-slash'} text-sm`}></i>
          </button>
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="hidden sm:inline-flex p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-primary"
              title={`${t('shortcuts.title')} (?)`}
              aria-label={t('shortcuts.title')}
            >
              <i className="fas fa-keyboard text-sm"></i>
            </button>
          )}
        </div>
      </div>

      {mailbox && (
        <div className="px-4 py-2.5 bg-muted/30 border-b text-xs text-muted-foreground">
          <div className="flex justify-between items-center mb-1">
            <span>{t('mailbox.created')}:</span>
            <span>{formatFullDate(mailbox.createdAt)}</span>
          </div>
          <div className="flex justify-between items-center mb-1">
            <span>{t('mailbox.expiresAt')}:</span>
            <span>{formatFullDate(mailbox.expiresAt)}</span>
          </div>
          <div className="flex justify-between items-center">
            <span>{t('mailbox.timeLeft')}:</span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-foreground">
                {calculateTimeLeft(mailbox.expiresAt)}
              </span>
              <button
                type="button"
                onClick={handleExtend}
                disabled={isExtending}
                className="px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 font-medium transition-colors disabled:opacity-50"
              >
                <i className="fas fa-plus-circle mr-1"></i>
                {t('mailbox.extend')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search bar */}
      {emails.length > 0 && (
        <div className="px-4 py-2 border-b bg-background/50">
          <div className="relative">
            <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground"></i>
            <input
              id="inbox-search-input"
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('email.searchPlaceholder')}
              className="w-full pl-8 pr-8 py-1.5 text-sm border rounded-md bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t('email.clearSearch')}
                title={t('email.clearSearch')}
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex justify-between items-center px-4 py-2 bg-muted/30">
        <span className="text-sm text-muted-foreground">
          {filteredEmails.length}{' '}
          {filteredEmails.length === 1 ? t('email.message') : t('email.messages')}
        </span>
        <span className="text-xs text-muted-foreground">
          {autoRefresh ? t('email.autoRefreshOn') : t('email.autoRefreshOff')}
        </span>
      </div>

      {emails.length === 0 ? (
        <div className="p-6 text-center text-muted-foreground">
          <p>{t('email.emptyInbox')}</p>
          <p className="text-sm mt-2">{t('email.waitingForEmails')}</p>
        </div>
      ) : filteredEmails.length === 0 ? (
        <div className="p-6 text-center text-muted-foreground">
          <p>{t('email.noSearchResults')}</p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-2 text-xs text-primary hover:underline"
          >
            {t('email.clearSearch')}
          </button>
        </div>
      ) : (
        <ul className="divide-y">
          {filteredEmails.map(email => {
            const otpCode = extractOtpCode(email.subject, email.textPreview);
            return (
              <React.Fragment key={email.id}>
                <li
                  className={`p-4 cursor-pointer hover:bg-muted/50 transition-colors ${
                    selectedEmailId === email.id ? 'bg-muted' : ''
                  } ${!email.isRead ? 'font-semibold' : ''}`}
                  onClick={() =>
                    onSelectEmail(selectedEmailId === email.id ? null : email.id)
                  }
                >
                  <div className="flex justify-between items-center mb-1 gap-2">
                    <span className="truncate">
                      {!email.isRead && (
                        <span className="inline-block w-2 h-2 rounded-full bg-primary mr-2 align-middle"></span>
                      )}
                      {email.fromName || email.fromAddress}
                    </span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {email.hasAttachments && (
                        <i className="fas fa-paperclip mr-1.5" title={t('email.attachments')}></i>
                      )}
                      {formatDate(email.receivedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm truncate">
                      {email.subject || t('email.noSubject')}
                    </div>
                    {otpCode && (
                      <button
                        type="button"
                        onClick={e => handleCopyOtp(e, email.id, otpCode)}
                        className="shrink-0 px-2 py-0.5 text-xs font-mono font-semibold rounded bg-primary/15 text-primary hover:bg-primary/25 transition-colors"
                        title={t('email.copyOtp', { code: otpCode })}
                      >
                        <i className="fas fa-key mr-1"></i>
                        {copiedOtpId === email.id
                          ? t('email.otpCopied', { code: otpCode })
                          : otpCode}
                      </button>
                    )}
                  </div>
                </li>
                {selectedEmailId === email.id && (
                  <li className="border-t border-muted">
                    <EmailDetail
                      emailId={email.id}
                      onClose={() => onSelectEmail(null)}
                    />
                  </li>
                )}
              </React.Fragment>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default EmailList;
