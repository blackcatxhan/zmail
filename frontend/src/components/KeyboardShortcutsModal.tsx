import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

interface KeyboardShortcutsModalProps {
  onClose: () => void;
}

const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ onClose }) => {
  const { t } = useTranslation();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const shortcuts = [
    { key: 'R', desc: t('shortcuts.refresh') },
    { key: 'C', desc: t('shortcuts.copy') },
    { key: 'N', desc: t('shortcuts.newMailbox') },
    { key: '/', desc: t('shortcuts.search') },
    { key: 'Esc', desc: t('shortcuts.close') },
    { key: '?', desc: t('shortcuts.help') },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('shortcuts.title')}
    >
      <div
        className="w-full max-w-sm rounded-lg border bg-popover p-6 text-popover-foreground shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <i className="fas fa-keyboard text-primary"></i>
            <h3 className="text-base font-semibold">{t('shortcuts.title')}</h3>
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

        <ul className="divide-y text-sm">
          {shortcuts.map(item => (
            <li key={item.key} className="py-2 flex items-center justify-between gap-4">
              <span className="text-muted-foreground">{item.desc}</span>
              <kbd className="px-2 py-0.5 text-xs font-mono font-semibold rounded border bg-muted text-foreground">
                {item.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default KeyboardShortcutsModal;
