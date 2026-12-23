import React, { useState, useEffect, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { MailboxContext } from '../contexts/MailboxContext';
import { EMAIL_DOMAIN } from '../config';

const UnlockMailboxModal: React.FC = () => {
  const { t } = useTranslation();
  const { lockedAddress, setLockedAddress, unlockMailbox, mailbox, createNewMailbox } =
    useContext(MailboxContext);

  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPassword('');
    setError(null);
  }, [lockedAddress]);

  if (!lockedAddress) return null;

  const fullAddress = lockedAddress.includes('@')
    ? lockedAddress
    : `${lockedAddress}@${EMAIL_DOMAIN}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError(t('mailbox.wrongPassword'));
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const result = await unlockMailbox(lockedAddress, password.trim());
    setIsSubmitting(false);

    if (!result.success) {
      if (result.rateLimited) {
        setError(t('mailbox.rateLimited', { seconds: result.retryAfter || 60 }));
      } else {
        setError(t('mailbox.wrongPassword'));
      }
    }
  };

  const handleCancel = () => {
    setLockedAddress(null);
    if (!mailbox) {
      createNewMailbox();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('mailbox.unlockTitle')}
    >
      <div className="w-full max-w-sm rounded-lg border bg-popover p-6 text-popover-foreground shadow-xl">
        <div className="flex items-center gap-2 mb-2">
          <i className="fas fa-lock text-primary"></i>
          <h3 className="text-base font-semibold">{t('mailbox.unlockTitle')}</h3>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          {t('mailbox.unlockDescription', { address: fullAddress })}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-2.5 rounded-md text-xs bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200">
              {error}
            </div>
          )}

          <input
            type="password"
            value={password}
            onChange={e => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
            placeholder={t('mailbox.pinLabel')}
            disabled={isSubmitting}
            autoFocus
            className="w-full px-3 py-2 text-sm border rounded-md bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm rounded-md bg-muted text-muted-foreground hover:bg-muted/80"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {isSubmitting ? t('common.loading') : t('mailbox.unlockButton')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UnlockMailboxModal;
