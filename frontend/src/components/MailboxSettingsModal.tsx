import React, { useState, useEffect, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { MailboxContext } from '../contexts/MailboxContext';

interface MailboxSettingsModalProps {
  onClose: () => void;
}

const MailboxSettingsModal: React.FC<MailboxSettingsModalProps> = ({ onClose }) => {
  const { t } = useTranslation();
  const { mailbox, updateCurrentMailboxSettings } = useContext(MailboxContext);

  const [pin, setPin] = useState('');
  const [removePin, setRemovePin] = useState(false);
  const [forwardToText, setForwardToText] = useState(
    (mailbox?.forwardTo || []).join(', ')
  );
  const [webhookUrl, setWebhookUrl] = useState(mailbox?.webhookUrl || '');
  const [isSaving, setIsSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!mailbox) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const forwardList = forwardToText
      .split(/[\s,;]+/)
      .map(s => s.trim())
      .filter(Boolean);

    setIsSaving(true);
    const result = await updateCurrentMailboxSettings({
      ...(removePin ? { removePassword: true } : pin.trim() ? { password: pin.trim() } : {}),
      forwardTo: forwardList,
      webhookUrl: webhookUrl.trim(),
    });
    setIsSaving(false);

    if (result.success) {
      onClose();
    } else if (result.error) {
      setLocalError(result.error);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('mailbox.settings')}
    >
      <div
        className="w-full max-w-lg rounded-lg border bg-popover p-6 text-popover-foreground shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <i className="fas fa-sliders-h text-primary"></i>
            <h3 className="text-base font-semibold">{t('mailbox.settings')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted"
            aria-label={t('common.close')}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {localError && (
            <div className="p-2.5 rounded-md text-xs bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200">
              {localError}
            </div>
          )}

          {/* PIN / Password Protection */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium flex items-center gap-1.5">
                <i className="fas fa-lock text-xs text-muted-foreground"></i>
                {t('mailbox.pinLabel')}
              </label>
              {mailbox.isProtected && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium">
                  {t('mailbox.protected')}
                </span>
              )}
            </div>
            <input
              type="password"
              value={pin}
              onChange={e => {
                setPin(e.target.value);
                if (e.target.value) setRemovePin(false);
              }}
              disabled={isSaving || removePin}
              placeholder={t('mailbox.pinPlaceholder')}
              className="w-full px-3 py-2 text-sm border rounded-md bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
            />
            {mailbox.isProtected && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={removePin}
                  onChange={e => {
                    setRemovePin(e.target.checked);
                    if (e.target.checked) setPin('');
                  }}
                  disabled={isSaving}
                />
                <span>{t('mailbox.removePin')}</span>
              </label>
            )}
          </div>

          {/* Multi-email Forwarding */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium flex items-center gap-1.5">
              <i className="fas fa-share text-xs text-muted-foreground"></i>
              {t('mailbox.forwardToLabel')}
            </label>
            <textarea
              rows={2}
              value={forwardToText}
              onChange={e => setForwardToText(e.target.value)}
              disabled={isSaving}
              placeholder={t('mailbox.forwardToPlaceholder')}
              className="w-full px-3 py-2 text-sm border rounded-md bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <p className="text-xs text-muted-foreground">{t('mailbox.forwardToHint')}</p>
          </div>

          {/* Webhook (Discord / Telegram / Custom URL) */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium flex items-center gap-1.5">
              <i className="fas fa-paper-plane text-xs text-muted-foreground"></i>
              {t('mailbox.webhookLabel')}
            </label>
            <input
              type="url"
              value={webhookUrl}
              onChange={e => setWebhookUrl(e.target.value)}
              disabled={isSaving}
              placeholder={t('mailbox.webhookPlaceholder')}
              className="w-full px-3 py-2 text-sm border rounded-md bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <p className="text-xs text-muted-foreground">{t('mailbox.webhookHint')}</p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm rounded-md bg-muted text-muted-foreground hover:bg-muted/80"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {isSaving ? t('common.loading') : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MailboxSettingsModal;
