import React, { useState, useRef, useEffect, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { createRandomMailbox, createCustomMailbox } from '../utils/api';
import { MailboxContext } from '../contexts/MailboxContext';
import QrCodeModal from './QrCodeModal';
import MailboxSettingsModal from './MailboxSettingsModal';

interface HeaderMailboxProps {
  mailbox: Mailbox | null;
  onMailboxChange: (mailbox: Mailbox) => void;
  domain: string;
  isLoading: boolean;
}

const HeaderMailbox: React.FC<HeaderMailboxProps> = ({
  mailbox,
  onMailboxChange,
  domain,
  isLoading,
}) => {
  const { t } = useTranslation();
  const { recentMailboxes, switchToMailbox, removeRecentMailbox, deleteMailbox, setLockedAddress } =
    useContext(MailboxContext);

  const [isCustomMode, setIsCustomMode] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [customAddress, setCustomAddress] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [showCopyTooltip, setShowCopyTooltip] = useState(false);
  const [showShareTooltip, setShowShareTooltip] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [customAddressError, setCustomAddressError] = useState<string | null>(null);
  const [customAddressSuccess, setCustomAddressSuccess] = useState<string | null>(null);
  const [showRefreshSuccess, setShowRefreshSuccess] = useState(false);

  const desktopHistoryRef = useRef<HTMLDivElement>(null);
  const mobileHistoryRef = useRef<HTMLDivElement>(null);
  const copyTooltipTimeoutRef = useRef<number | null>(null);
  const shareTooltipTimeoutRef = useRef<number | null>(null);
  const refreshSuccessTimeoutRef = useRef<number | null>(null);
  const successMessageTimeoutRef = useRef<number | null>(null);
  const errorMessageTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTooltipTimeoutRef.current) window.clearTimeout(copyTooltipTimeoutRef.current);
      if (shareTooltipTimeoutRef.current) window.clearTimeout(shareTooltipTimeoutRef.current);
      if (refreshSuccessTimeoutRef.current) window.clearTimeout(refreshSuccessTimeoutRef.current);
      if (successMessageTimeoutRef.current) window.clearTimeout(successMessageTimeoutRef.current);
      if (errorMessageTimeoutRef.current) window.clearTimeout(errorMessageTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isHistoryOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktop = desktopHistoryRef.current?.contains(target);
      const inMobile = mobileHistoryRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setIsHistoryOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsHistoryOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isHistoryOpen]);

  if (!mailbox || isLoading) return null;

  const fullAddress = mailbox.address.includes('@')
    ? mailbox.address
    : `${mailbox.address}@${domain}`;
  const shareUrl = `${window.location.origin}/m/${encodeURIComponent(mailbox.address)}`;

  const copyToClipboard = () => {
    setCopyError(null);
    navigator.clipboard
      .writeText(fullAddress)
      .then(() => {
        setShowCopyTooltip(true);
        if (copyTooltipTimeoutRef.current) window.clearTimeout(copyTooltipTimeoutRef.current);
        copyTooltipTimeoutRef.current = window.setTimeout(() => setShowCopyTooltip(false), 2000);
      })
      .catch(() => {
        setCopyError(t('mailbox.copyFailed'));
        if (errorMessageTimeoutRef.current) window.clearTimeout(errorMessageTimeoutRef.current);
        errorMessageTimeoutRef.current = window.setTimeout(() => setCopyError(null), 3000);
      });
  };

  const copyShareLink = () => {
    navigator.clipboard
      .writeText(shareUrl)
      .then(() => {
        setShowShareTooltip(true);
        if (shareTooltipTimeoutRef.current) window.clearTimeout(shareTooltipTimeoutRef.current);
        shareTooltipTimeoutRef.current = window.setTimeout(() => setShowShareTooltip(false), 2000);
      })
      .catch(() => {});
  };

  const handleRefreshMailbox = async () => {
    setRefreshError(null);
    setIsActionLoading(true);
    const result = await createRandomMailbox();
    setIsActionLoading(false);

    if (result.success && result.mailbox) {
      onMailboxChange(result.mailbox);
      setShowRefreshSuccess(true);
      if (refreshSuccessTimeoutRef.current) window.clearTimeout(refreshSuccessTimeoutRef.current);
      refreshSuccessTimeoutRef.current = window.setTimeout(() => setShowRefreshSuccess(false), 3000);
    } else if ('rateLimited' in result && result.rateLimited) {
      setRefreshError(t('mailbox.rateLimited', { seconds: result.retryAfter || 60 }));
      if (errorMessageTimeoutRef.current) window.clearTimeout(errorMessageTimeoutRef.current);
      errorMessageTimeoutRef.current = window.setTimeout(() => setRefreshError(null), 3500);
    } else {
      setRefreshError(t('mailbox.refreshFailed'));
      if (errorMessageTimeoutRef.current) window.clearTimeout(errorMessageTimeoutRef.current);
      errorMessageTimeoutRef.current = window.setTimeout(() => setRefreshError(null), 3000);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomAddressError(null);
    setCustomAddressSuccess(null);

    const cleaned = customAddress.trim().split('@')[0];
    if (!cleaned) {
      setCustomAddressError(t('mailbox.invalidAddress'));
      return;
    }

    setIsActionLoading(true);
    // openIfExists = true allows seamlessly re-entering a previous active mailbox
    const result = await createCustomMailbox(cleaned, 24, true);
    setIsActionLoading(false);

    if (result.success && result.mailbox) {
      onMailboxChange(result.mailbox);
      setCustomAddressSuccess(
        result.existed ? t('mailbox.openExistingSuccess') : t('mailbox.createSuccess')
      );

      if (successMessageTimeoutRef.current) window.clearTimeout(successMessageTimeoutRef.current);
      successMessageTimeoutRef.current = window.setTimeout(() => {
        setIsCustomMode(false);
        setCustomAddress('');
        setCustomAddressSuccess(null);
      }, 1500);
    } else if ('requiresPassword' in result && result.requiresPassword) {
      setIsCustomMode(false);
      setCustomAddress('');
      setLockedAddress(cleaned.toLowerCase());
    } else if ('rateLimited' in result && result.rateLimited) {
      setCustomAddressError(t('mailbox.rateLimited', { seconds: result.retryAfter || 60 }));
    } else {
      const errText = String(result.error || '').toLowerCase();
      if (errText.includes('already exists') || errText.includes('已存在')) {
        setCustomAddressError(t('mailbox.addressExists'));
      } else if (errText.includes('invalid') || errText.includes('无效')) {
        setCustomAddressError(t('mailbox.invalidAddress'));
      } else {
        setCustomAddressError(t('mailbox.createFailed'));
      }
    }
  };

  const handleDeleteCurrent = async () => {
    if (!window.confirm(t('mailbox.deleteConfirm'))) return;
    setIsActionLoading(true);
    await deleteMailbox();
    setIsActionLoading(false);
  };

  const handleCancelCustom = () => {
    setIsCustomMode(false);
    setCustomAddress('');
    setCustomAddressError(null);
    setCustomAddressSuccess(null);
  };

  const formatShortTimeLeft = (expiresAt: number) => {
    const remaining = expiresAt - Math.floor(Date.now() / 1000);
    if (remaining <= 0) return t('mailbox.expired');
    const hours = Math.floor(remaining / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);
    return hours > 0
      ? t('mailbox.expiresInTime', { hours, minutes })
      : t('mailbox.expiresInMinutes', { minutes });
  };

  const renderMobileAddress = () => {
    const [username, domainPart] = fullAddress.split('@');
    const displayUsername = username.length > 10 ? `${username.substring(0, 8)}...` : username;
    return (
      <code className="bg-muted px-2 py-1 rounded text-xs font-medium truncate max-w-[120px]">
        {displayUsername}@{domainPart}
      </code>
    );
  };

  const buttonBaseClass =
    'flex items-center justify-center rounded-md transition-all duration-200';
  const iconButtonClass = `${buttonBaseClass} hover:bg-primary/20 hover:text-primary hover:scale-110`;
  const customizeButtonClass = `${buttonBaseClass} bg-primary text-primary-foreground hover:bg-primary/80 hover:scale-110`;

  const renderHistoryDropdown = (
    sizeClass: string,
    iconSize: string,
    containerRef: React.RefObject<HTMLDivElement>
  ) => (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsHistoryOpen(!isHistoryOpen)}
        className={`${sizeClass} ${iconButtonClass}`}
        aria-label={t('mailbox.recentMailboxes')}
        title={t('mailbox.recentMailboxes')}
      >
        <i className={`fas fa-history ${iconSize}`}></i>
      </button>

      {isHistoryOpen && (
        <div className="absolute right-0 mt-2 w-72 bg-popover text-popover-foreground border rounded-md shadow-lg z-30">
          <div className="px-3 py-2 border-b text-xs font-semibold text-muted-foreground flex items-center justify-between">
            <span>{t('mailbox.recentMailboxes')}</span>
            <span>{recentMailboxes.length}</span>
          </div>
          {recentMailboxes.length === 0 ? (
            <div className="px-3 py-4 text-xs text-center text-muted-foreground">
              {t('mailbox.noRecentMailboxes')}
            </div>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y">
              {recentMailboxes.map(item => {
                const isCurrent =
                  item.address.toLowerCase() === mailbox.address.toLowerCase();
                const itemFull = item.address.includes('@')
                  ? item.address
                  : `${item.address}@${domain}`;
                return (
                  <li
                    key={item.address}
                    className={`flex items-center justify-between px-3 py-2 text-xs hover:bg-muted/60 ${
                      isCurrent ? 'bg-primary/10' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="flex-1 text-left truncate mr-2"
                      onClick={async () => {
                        setIsHistoryOpen(false);
                        if (!isCurrent) {
                          await switchToMailbox(item.address);
                        }
                      }}
                      title={t('mailbox.switchMailbox')}
                    >
                      <div className={`truncate ${isCurrent ? 'font-bold text-primary' : 'font-medium'}`}>
                        {itemFull}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatShortTimeLeft(item.expiresAt)}
                      </div>
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => removeRecentMailbox(item.address)}
                        className="p-1 text-muted-foreground hover:text-destructive rounded"
                        title={t('mailbox.removeFromHistory')}
                        aria-label={t('mailbox.removeFromHistory')}
                      >
                        <i className="fas fa-times text-xs"></i>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex items-center">
      {isCustomMode ? (
        <form onSubmit={handleCreateCustom} className="flex flex-col space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center">
              <input
                type="text"
                value={customAddress}
                onChange={e => {
                  setCustomAddress(e.target.value);
                  if (customAddressError) setCustomAddressError(null);
                  if (customAddressSuccess) setCustomAddressSuccess(null);
                }}
                className={`w-32 md:w-40 px-2 py-1 text-sm border rounded-l-md bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${
                  customAddressError ? 'border-red-500' : ''
                }`}
                placeholder={t('mailbox.customAddressPlaceholder')}
                disabled={isActionLoading}
                autoFocus
              />
              <span className="px-2 py-1 text-sm border-y border-r rounded-r-md bg-muted">
                @{domain}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelCustom}
              className="px-2 py-1 text-sm rounded-md bg-muted text-muted-foreground hover:bg-muted/80 transition-colors"
              disabled={isActionLoading}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="px-2 py-1 text-sm rounded-md bg-primary text-primary-foreground hover:bg-primary/80 transition-colors"
              disabled={isActionLoading}
            >
              {isActionLoading ? t('common.loading') : t('common.confirm')}
            </button>
          </div>

          {customAddressError && (
            <div className="text-red-500 text-xs px-1">{customAddressError}</div>
          )}
          {customAddressSuccess && (
            <div className="text-green-600 dark:text-green-400 text-xs px-1">
              {customAddressSuccess}
            </div>
          )}
        </form>
      ) : (
        <>
          {/* Desktop */}
          <div className="hidden md:flex items-center flex-col">
            <div className="flex items-center gap-1">
              <code className="px-2 py-1 text-sm font-medium flex items-center gap-1.5">
                {mailbox.isProtected && (
                  <i className="fas fa-lock text-xs text-primary" title={t('mailbox.protected')}></i>
                )}
                <span>{fullAddress}</span>
              </code>

              <div className="relative">
                <button
                  type="button"
                  onClick={copyToClipboard}
                  className={`w-8 h-8 ${iconButtonClass}`}
                  aria-label={t('common.copy')}
                  title={t('common.copy')}
                >
                  <i className="fas fa-copy text-sm"></i>
                </button>
                {showCopyTooltip && (
                  <div className="absolute top-9 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs py-1 px-2 rounded shadow-lg whitespace-nowrap z-20">
                    {t('mailbox.copySuccess')}
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={copyShareLink}
                  className={`w-8 h-8 ${iconButtonClass}`}
                  aria-label={t('mailbox.shareLink')}
                  title={t('mailbox.shareLink')}
                >
                  <i className="fas fa-link text-sm"></i>
                </button>
                {showShareTooltip && (
                  <div className="absolute top-9 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs py-1 px-2 rounded shadow-lg whitespace-nowrap z-20">
                    {t('mailbox.shareLinkCopied')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsQrOpen(true)}
                className={`w-8 h-8 ${iconButtonClass}`}
                aria-label={t('mailbox.qrCode')}
                title={t('mailbox.qrCode')}
              >
                <i className="fas fa-qrcode text-sm"></i>
              </button>

              {renderHistoryDropdown('w-8 h-8', 'text-sm', desktopHistoryRef)}

              <div className="relative">
                <button
                  type="button"
                  onClick={handleRefreshMailbox}
                  className={`w-8 h-8 bg-muted ${iconButtonClass}`}
                  disabled={isActionLoading}
                  title={t('mailbox.refresh')}
                  aria-label={t('mailbox.refresh')}
                >
                  <i className="fas fa-sync-alt text-sm"></i>
                </button>
                {showRefreshSuccess && (
                  <div className="absolute top-9 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs py-1 px-2 rounded shadow-lg whitespace-nowrap z-20">
                    {t('mailbox.refreshSuccess')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsCustomMode(true)}
                className={`w-8 h-8 ${customizeButtonClass}`}
                disabled={isActionLoading}
                title={t('mailbox.customize')}
                aria-label={t('mailbox.customize')}
              >
                <i className="fas fa-edit text-sm"></i>
              </button>

              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className={`w-8 h-8 ${iconButtonClass}`}
                disabled={isActionLoading}
                title={t('mailbox.settings')}
                aria-label={t('mailbox.settings')}
              >
                <i className="fas fa-cog text-sm"></i>
              </button>

              <button
                type="button"
                onClick={handleDeleteCurrent}
                className={`w-8 h-8 ${buttonBaseClass} hover:bg-red-500/20 text-red-500 hover:scale-110`}
                disabled={isActionLoading}
                title={t('common.delete')}
                aria-label={t('common.delete')}
              >
                <i className="fas fa-trash-alt text-sm"></i>
              </button>
            </div>

            {(copyError || refreshError) && (
              <div className="text-red-500 text-xs mt-1">{copyError || refreshError}</div>
            )}
          </div>

          {/* Mobile */}
          <div className="flex md:hidden items-center flex-col">
            <div className="flex items-center gap-0.5">
              {renderMobileAddress()}

              <div className="relative">
                <button
                  type="button"
                  onClick={copyToClipboard}
                  className={`w-7 h-7 ${iconButtonClass}`}
                  aria-label={t('common.copy')}
                  title={t('common.copy')}
                >
                  <i className="fas fa-copy text-xs"></i>
                </button>
                {showCopyTooltip && (
                  <div className="absolute top-8 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs py-1 px-2 rounded shadow-lg whitespace-nowrap z-20">
                    {t('mailbox.copySuccess')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsQrOpen(true)}
                className={`w-7 h-7 ${iconButtonClass}`}
                aria-label={t('mailbox.qrCode')}
                title={t('mailbox.qrCode')}
              >
                <i className="fas fa-qrcode text-xs"></i>
              </button>

              {renderHistoryDropdown('w-7 h-7', 'text-xs', mobileHistoryRef)}

              <div className="relative">
                <button
                  type="button"
                  onClick={handleRefreshMailbox}
                  className={`w-7 h-7 bg-muted ${iconButtonClass}`}
                  disabled={isActionLoading}
                  title={t('mailbox.refresh')}
                  aria-label={t('mailbox.refresh')}
                >
                  <i className="fas fa-sync-alt text-xs"></i>
                </button>
                {showRefreshSuccess && (
                  <div className="absolute top-8 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs py-1 px-2 rounded shadow-lg whitespace-nowrap z-20">
                    {t('mailbox.refreshSuccess')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className={`w-7 h-7 ${iconButtonClass}`}
                disabled={isActionLoading}
                title={t('mailbox.settings')}
                aria-label={t('mailbox.settings')}
              >
                <i className="fas fa-cog text-xs"></i>
              </button>

              <button
                type="button"
                onClick={() => setIsCustomMode(true)}
                className={`w-7 h-7 ${customizeButtonClass}`}
                disabled={isActionLoading}
                title={t('mailbox.customize')}
                aria-label={t('mailbox.customize')}
              >
                <i className="fas fa-edit text-xs"></i>
              </button>
            </div>

            {(copyError || refreshError) && (
              <div className="text-red-500 text-xs mt-1">{copyError || refreshError}</div>
            )}
          </div>
        </>
      )}

      {isQrOpen && (
        <QrCodeModal
          address={fullAddress}
          shareUrl={shareUrl}
          onClose={() => setIsQrOpen(false)}
        />
      )}

      {isSettingsOpen && (
        <MailboxSettingsModal onClose={() => setIsSettingsOpen(false)} />
      )}
    </div>
  );
};

export default HeaderMailbox;
