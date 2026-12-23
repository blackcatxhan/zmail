import React, { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import EmailList from '../components/EmailList';
import KeyboardShortcutsModal from '../components/KeyboardShortcutsModal';
import { MailboxContext } from '../contexts/MailboxContext';
import Container from '../components/Container';
import { EMAIL_DOMAIN } from '../config';

const StructuredData: React.FC = () => {
  const { t } = useTranslation();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: t('seo.title'),
    applicationCategory: 'UtilityApplication',
    operatingSystem: 'All',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: t('seo.currency'),
    },
    description: t('seo.description'),
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.8',
      ratingCount: '1024',
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
};

const HomePage: React.FC = () => {
  const { t } = useTranslation();
  const {
    mailbox,
    isLoading,
    emails,
    selectedEmail,
    setSelectedEmail,
    isEmailsLoading,
    refreshEmails,
    createNewMailbox,
    showToastSuccess,
    showToastError,
  } = useContext(MailboxContext);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Global keyboard shortcuts (R, C, N, /, Esc, ?)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable) return;

      if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
        event.preventDefault();
        setShowShortcuts(prev => !prev);
        return;
      }

      if (event.key === 'Escape') {
        if (showShortcuts) {
          setShowShortcuts(false);
        } else if (selectedEmail) {
          setSelectedEmail(null);
        }
        return;
      }

      if (showShortcuts) return;

      const key = event.key.toLowerCase();
      if (key === 'r') {
        event.preventDefault();
        refreshEmails();
      } else if (key === 'c' && mailbox) {
        event.preventDefault();
        const fullAddress = mailbox.address.includes('@')
          ? mailbox.address
          : `${mailbox.address}@${EMAIL_DOMAIN}`;
        navigator.clipboard
          .writeText(fullAddress)
          .then(() => showToastSuccess(t('mailbox.copySuccess')))
          .catch(() => showToastError(t('mailbox.copyFailed')));
      } else if (key === 'n') {
        event.preventDefault();
        createNewMailbox();
      } else if (event.key === '/') {
        const searchInput = document.getElementById('inbox-search-input');
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    mailbox,
    selectedEmail,
    setSelectedEmail,
    refreshEmails,
    createNewMailbox,
    showShortcuts,
    showToastSuccess,
    showToastError,
    t,
  ]);

  if (isLoading) {
    return (
      <Container>
        <div className="flex justify-center items-center min-h-[50vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </Container>
    );
  }

  return (
    <Container>
      <StructuredData />
      <EmailList
        emails={emails}
        selectedEmailId={selectedEmail}
        onSelectEmail={setSelectedEmail}
        isLoading={isEmailsLoading}
        onOpenShortcuts={() => setShowShortcuts(true)}
      />
      {showShortcuts && (
        <KeyboardShortcutsModal onClose={() => setShowShortcuts(false)} />
      )}
    </Container>
  );
};

export default HomePage;
