import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';

interface QrCodeModalProps {
  address: string;
  shareUrl: string;
  onClose: () => void;
}

const QrCodeModal: React.FC<QrCodeModalProps> = ({ address, shareUrl, onClose }) => {
  const { t } = useTranslation();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'address' | 'link' | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(address, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(url => {
        if (active) setQrDataUrl(url);
      })
      .catch(err => {
        console.error('Failed to generate QR code:', err);
      });

    return () => {
      active = false;
    };
  }, [address]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCopy = (value: string, type: 'address' | 'link') => {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 2000);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('mailbox.qrCodeTitle')}
    >
      <div
        className="w-full max-w-sm rounded-lg border bg-popover p-6 text-popover-foreground shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold">{t('mailbox.qrCodeTitle')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted"
            aria-label={t('common.close')}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="flex flex-col items-center space-y-4">
          <div className="rounded-lg border bg-white p-3">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={address} className="w-52 h-52" />
            ) : (
              <div className="w-52 h-52 flex items-center justify-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
              </div>
            )}
          </div>

          <code className="w-full text-center text-xs bg-muted px-3 py-2 rounded break-all">
            {address}
          </code>

          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={() => handleCopy(address, 'address')}
              className="flex-1 px-3 py-2 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <i className="fas fa-copy mr-1.5"></i>
              {copiedType === 'address' ? t('common.copied') : t('common.copy')}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(shareUrl, 'link')}
              className="flex-1 px-3 py-2 text-xs font-medium rounded-md bg-muted hover:bg-muted/80 transition-colors"
            >
              <i className="fas fa-link mr-1.5"></i>
              {copiedType === 'link' ? t('common.copied') : t('mailbox.shareLink')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QrCodeModal;
