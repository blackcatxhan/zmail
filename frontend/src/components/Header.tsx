import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';
import HeaderMailbox from './HeaderMailbox';
import Container from './Container';
import { EMAIL_DOMAIN } from '../config';

interface HeaderProps {
  mailbox: Mailbox | null;
  onMailboxChange?: (mailbox: Mailbox) => void;
  isLoading?: boolean;
}

const Header: React.FC<HeaderProps> = ({
  mailbox = null,
  onMailboxChange = () => {},
  isLoading = false,
}) => {
  const { t } = useTranslation();

  return (
    <header className="border-b">
      <Container>
        <div className="flex flex-wrap items-center justify-between py-3 gap-3">
          <Link to="/" className="text-xl md:text-2xl font-bold truncate">
            {t('app.title')}
          </Link>

          <div className="flex items-center bg-muted/70 rounded-md px-3 py-1.5">
            {mailbox && (
              <HeaderMailbox
                mailbox={mailbox}
                onMailboxChange={onMailboxChange}
                domain={EMAIL_DOMAIN}
                isLoading={isLoading}
              />
            )}
            <div
              className={`${
                mailbox ? 'ml-2 pl-2 border-l border-muted-foreground/20' : ''
              } flex items-center gap-0.5`}
            >
              <ThemeToggle />
              <LanguageSwitcher />
              <a
                href="https://github.com/blackcatxhan/zmail"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 flex items-center justify-center rounded-md transition-all duration-200 hover:bg-primary/20 hover:text-primary hover:scale-110"
                aria-label="GitHub"
                title="GitHub"
              >
                <i className="fab fa-github text-base"></i>
              </a>
            </div>
          </div>
        </div>
      </Container>
    </header>
  );
};

export default Header;
