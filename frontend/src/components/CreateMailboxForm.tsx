import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { createRandomMailbox, createCustomMailbox } from '../utils/api';

interface CreateMailboxFormProps {
  onMailboxCreated: (address: string) => void;
}

const CreateMailboxForm: React.FC<CreateMailboxFormProps> = ({ onMailboxCreated }) => {
  const { t } = useTranslation();
  const [isCustom, setIsCustom] = useState(false);
  const [customAddress, setCustomAddress] = useState('');
  const expiresInHours = 24;
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const errorTimeoutRef = useRef<number | null>(null);
  const successTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (errorTimeoutRef.current) {
        window.clearTimeout(errorTimeoutRef.current);
      }
      if (successTimeoutRef.current) {
        window.clearTimeout(successTimeoutRef.current);
      }
    };
  }, []);

  const showTempError = (msg: string) => {
    setErrorMessage(msg);
    if (errorTimeoutRef.current) {
      window.clearTimeout(errorTimeoutRef.current);
    }
    errorTimeoutRef.current = window.setTimeout(() => {
      setErrorMessage(null);
    }, 3000);
  };

  const handleCreateRandom = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    try {
      const result = await createRandomMailbox(expiresInHours);
      if (result.success && result.mailbox) {
        setSuccessMessage(t('mailbox.createSuccess'));
        if (successTimeoutRef.current) {
          window.clearTimeout(successTimeoutRef.current);
        }
        successTimeoutRef.current = window.setTimeout(() => {
          onMailboxCreated(result.mailbox.address);
        }, 1500);
      } else {
        showTempError(t('mailbox.createFailed'));
      }
    } catch {
      showTempError(t('mailbox.createFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!customAddress.trim()) {
      showTempError(t('mailbox.invalidAddress'));
      return;
    }

    setIsLoading(true);
    try {
      const result = await createCustomMailbox(customAddress, expiresInHours);
      if (result.success && result.mailbox) {
        setSuccessMessage(t('mailbox.createSuccess'));
        if (successTimeoutRef.current) {
          window.clearTimeout(successTimeoutRef.current);
        }
        successTimeoutRef.current = window.setTimeout(() => {
          onMailboxCreated(result.mailbox.address);
        }, 1500);
      } else {
        const errText = String(result.error || '').toLowerCase();
        if (errText.includes('already exists') || errText.includes('已存在')) {
          showTempError(t('mailbox.addressExists'));
        } else if (errText.includes('invalid') || errText.includes('无效')) {
          showTempError(t('mailbox.invalidAddress'));
        } else {
          showTempError(t('mailbox.createFailed'));
        }
      }
    } catch {
      showTempError(t('mailbox.createFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="border rounded-lg p-6">
      {(errorMessage || successMessage) && (
        <div className={`p-3 mb-4 rounded-md ${errorMessage ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
          {errorMessage || successMessage}
        </div>
      )}

      <div className="flex mb-6">
        <button
          type="button"
          className={`flex-1 py-2 px-4 rounded-l-md ${
            !isCustom ? 'bg-primary text-primary-foreground' : 'bg-muted'
          }`}
          onClick={() => setIsCustom(false)}
        >
          {t('mailbox.createRandom')}
        </button>
        <button
          type="button"
          className={`flex-1 py-2 px-4 rounded-r-md ${
            isCustom ? 'bg-primary text-primary-foreground' : 'bg-muted'
          }`}
          onClick={() => setIsCustom(true)}
        >
          {t('mailbox.createCustom')}
        </button>
      </div>

      {isCustom ? (
        <form onSubmit={handleCreateCustom}>
          <div className="flex flex-col space-y-4">
            <div className="flex">
              <input
                type="text"
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                className="flex-1 px-3 py-2 border rounded-l-md focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder={t('mailbox.customAddressPlaceholder')}
                disabled={isLoading}
              />
              <button
                type="submit"
                className="px-4 py-2 bg-primary text-primary-foreground rounded-r-md hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary"
                disabled={isLoading}
              >
                {isLoading ? t('common.loading') : t('common.create')}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={handleCreateRandom}
          className="w-full px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary"
          disabled={isLoading}
        >
          {isLoading ? t('common.loading') : t('mailbox.createRandom')}
        </button>
      )}
    </div>
  );
};

export default CreateMailboxForm;
