import React, { useContext } from 'react';
import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from './Header';
import Footer from './Footer';
import SEO from './SEO';
import UnlockMailboxModal from './UnlockMailboxModal';
import { MailboxContext } from '../contexts/MailboxContext';
import { EMAIL_DOMAIN } from '../config';

const Layout: React.FC = () => {
  const { t } = useTranslation();
  const { mailbox, setMailbox, isLoading, unreadCount } = useContext(MailboxContext);

  const getSEOProps = () => {
    const defaultProps = {
      title: t('seo.title'),
      description: t('seo.description'),
      keywords: t('seo.keywords'),
    };

    if (mailbox) {
      const fullAddress = mailbox.address.includes('@')
        ? mailbox.address
        : `${mailbox.address}@${EMAIL_DOMAIN}`;
      return {
        ...defaultProps,
        description: t('seo.mailboxDescription', { address: fullAddress }),
      };
    }

    return defaultProps;
  };

  return (
    <div className="flex min-h-screen flex-col">
      <SEO {...getSEOProps()} unreadCount={unreadCount} />
      <Header
        mailbox={mailbox}
        onMailboxChange={setMailbox}
        isLoading={isLoading}
      />
      <main className="flex-1 py-6">
        <Outlet />
      </main>
      <Footer />
      <UnlockMailboxModal />
    </div>
  );
};

export default Layout;
