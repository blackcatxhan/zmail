import React, { useState, useEffect, useContext, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../config';
import { MailboxContext } from '../contexts/MailboxContext';
import { buildAuthHeaders, getMailboxPassword } from '../utils/api';
import { extractOtpCode, downloadEmailAsEml } from '../utils/otp';

interface EmailDetailProps {
  emailId: string;
  onClose: () => void;
}

interface Attachment {
  id: string;
  emailId: string;
  filename: string;
  mimeType: string;
  size: number;
  createdAt: number;
  isLarge: boolean;
  chunksCount: number;
}

const stripHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
};

const EmailDetail: React.FC<EmailDetailProps> = ({ emailId, onClose }) => {
  const { t, i18n } = useTranslation();
  const { mailbox, emailCache, addToEmailCache, removeEmail, markEmailAsRead } =
    useContext(MailboxContext);
  const [email, setEmail] = useState<Email | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [viewMode, setViewMode] = useState<'html' | 'text'>('html');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingAttachments, setIsLoadingAttachments] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedOtp, setCopiedOtp] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);
  const errorTimeoutRef = useRef<number | null>(null);
  const successTimeoutRef = useRef<number | null>(null);
  const emailCacheRef = useRef(emailCache);

  useEffect(() => {
    emailCacheRef.current = emailCache;
  }, [emailCache]);

  useEffect(() => {
    return () => {
      if (errorTimeoutRef.current) window.clearTimeout(errorTimeoutRef.current);
      if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const fetchAttachments = async (targetEmailId: string, emailData: Email) => {
      try {
        setIsLoadingAttachments(true);
        const response = await fetch(
          `${API_BASE_URL}/api/emails/${encodeURIComponent(targetEmailId)}/attachments`,
          { headers: buildAuthHeaders(mailbox?.address) }
        );

        if (!response.ok) {
          if (response.status === 404) {
            if (!cancelled) setAttachments([]);
            return;
          }
          throw new Error('Failed to fetch attachments');
        }

        const data = await response.json();
        if (!cancelled && data.success) {
          setAttachments(data.attachments);
          addToEmailCache(targetEmailId, emailData, data.attachments);
        }
      } catch (error) {
        console.error('Error fetching attachments:', error);
      } finally {
        if (!cancelled) setIsLoadingAttachments(false);
      }
    };

    const fetchEmail = async () => {
      try {
        setErrorMessage(null);
        setSuccessMessage(null);

        const cached = emailCacheRef.current[emailId];
        if (cached) {
          setEmail(cached.email);
          setAttachments(cached.attachments);
          setViewMode(cached.email.htmlContent ? 'html' : 'text');
          setIsLoading(false);
          markEmailAsRead(emailId);
          return;
        }

        setIsLoading(true);
        setEmail(null);
        setAttachments([]);

        const response = await fetch(`${API_BASE_URL}/api/emails/${encodeURIComponent(emailId)}`, {
          headers: buildAuthHeaders(mailbox?.address),
        });

        if (!response.ok) {
          if (response.status === 404) {
            if (!cancelled) setEmail(null);
            return;
          }
          throw new Error('Failed to fetch email');
        }

        const data = await response.json();
        if (!cancelled && data.success) {
          setEmail(data.email);
          setViewMode(data.email.htmlContent ? 'html' : 'text');
          markEmailAsRead(emailId);

          if (data.email.hasAttachments) {
            await fetchAttachments(emailId, data.email);
          } else {
            addToEmailCache(emailId, data.email, []);
          }
        } else if (!cancelled) {
          throw new Error(data.error || 'Unknown error');
        }
      } catch {
        if (!cancelled) {
          setErrorMessage(t('email.fetchFailed'));
          if (errorTimeoutRef.current) window.clearTimeout(errorTimeoutRef.current);
          errorTimeoutRef.current = window.setTimeout(() => setErrorMessage(null), 3000);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchEmail();

    return () => {
      cancelled = true;
    };
  }, [emailId, addToEmailCache, markEmailAsRead, t]);

  const plainTextContent = useMemo(() => {
    if (!email) return '';
    if (email.textContent) return email.textContent;
    if (email.htmlContent) return stripHtml(email.htmlContent);
    return '';
  }, [email]);

  const detectedOtp = useMemo(() => {
    if (!email) return null;
    return extractOtpCode(email.subject, plainTextContent);
  }, [email, plainTextContent]);

  const handleCopyOtp = () => {
    if (!detectedOtp) return;
    navigator.clipboard.writeText(detectedOtp).then(() => {
      setCopiedOtp(true);
      window.setTimeout(() => setCopiedOtp(false), 2000);
    });
  };

  const handleCopyContent = () => {
    if (!plainTextContent) return;
    navigator.clipboard.writeText(plainTextContent).then(() => {
      setCopiedContent(true);
      window.setTimeout(() => setCopiedContent(false), 2000);
    });
  };

  const handleDelete = async () => {
    try {
      setErrorMessage(null);
      setSuccessMessage(null);

      const response = await fetch(`${API_BASE_URL}/api/emails/${encodeURIComponent(emailId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(mailbox?.address),
      });

      if (!response.ok) {
        throw new Error('Failed to delete email');
      }

      const data = await response.json();
      if (data.success) {
        setSuccessMessage(t('email.deleteSuccess'));
        removeEmail(emailId);

        if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
        successTimeoutRef.current = window.setTimeout(() => onClose(), 500);
      } else {
        throw new Error(data.error || 'Unknown error');
      }
    } catch {
      setErrorMessage(t('email.deleteFailed'));
      if (errorTimeoutRef.current) window.clearTimeout(errorTimeoutRef.current);
      errorTimeoutRef.current = window.setTimeout(() => setErrorMessage(null), 3000);
    }
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp * 1000);
    return new Intl.DateTimeFormat(i18n.resolvedLanguage || i18n.language || 'vi', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getFileType = (mimeType: string): string => {
    if (mimeType.startsWith('image/')) return 'image';
    if (mimeType.startsWith('video/')) return 'video';
    if (mimeType.startsWith('audio/')) return 'audio';
    if (mimeType === 'application/pdf') return 'pdf';
    if (mimeType.includes('text/')) return 'text';
    return 'file';
  };

  const getFileIcon = (mimeType: string): string => {
    const fileType = getFileType(mimeType);
    switch (fileType) {
      case 'image':
        return 'fa-file-image';
      case 'video':
        return 'fa-file-video';
      case 'audio':
        return 'fa-file-audio';
      case 'pdf':
        return 'fa-file-pdf';
      case 'text':
        return 'fa-file-alt';
      default:
        return 'fa-file';
    }
  };

  const getAttachmentUrl = (
    attachmentId: string,
    mode: 'download' | 'inline' | 'meta' = 'meta'
  ): string => {
    const base = `${API_BASE_URL}/api/attachments/${encodeURIComponent(attachmentId)}`;
    const params = new URLSearchParams();
    if (mode === 'download') params.set('download', 'true');
    if (mode === 'inline') {
      params.set('download', 'true');
      params.set('inline', 'true');
    }
    const pwd = mailbox?.address ? getMailboxPassword(mailbox.address) : '';
    if (pwd) params.set('password', pwd);
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const renderAttachmentPreview = (attachment: Attachment) => {
    const fileType = getFileType(attachment.mimeType);
    const previewUrl = getAttachmentUrl(attachment.id, 'inline');

    switch (fileType) {
      case 'image':
        return (
          <div className="mt-2 max-w-full overflow-hidden">
            <img
              src={previewUrl}
              alt={attachment.filename}
              className="max-w-full max-h-[300px] object-contain rounded border"
            />
          </div>
        );
      case 'video':
        return (
          <div className="mt-2">
            <video src={previewUrl} controls className="max-w-full max-h-[300px] rounded border">
              {t('email.videoNotSupported')}
            </video>
          </div>
        );
      case 'audio':
        return (
          <div className="mt-2">
            <audio src={previewUrl} controls className="w-full">
              {t('email.audioNotSupported')}
            </audio>
          </div>
        );
      case 'pdf':
        return (
          <div className="mt-2">
            <iframe
              src={previewUrl}
              className="w-full h-[400px] border rounded bg-white"
              title={attachment.filename}
            />
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="p-6 bg-background text-foreground">
      {(errorMessage || successMessage) && (
        <div
          className={`p-3 mb-4 rounded-md text-sm ${
            errorMessage
              ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'
              : 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
          }`}
        >
          {errorMessage || successMessage}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      ) : email ? (
        <div className="space-y-5">
          <div className="flex flex-wrap justify-between items-start gap-3">
            <div>
              <h2 className="text-xl font-semibold mb-2">
                {email.subject || t('email.noSubject')}
              </h2>
              <div className="text-sm text-muted-foreground space-y-0.5">
                <p>
                  <strong>{t('email.from')}:</strong>{' '}
                  {email.fromName ? `${email.fromName} <${email.fromAddress}>` : email.fromAddress}
                </p>
                <p>
                  <strong>{t('email.to')}:</strong> {email.toAddress}
                </p>
                <p>
                  <strong>{t('email.date')}:</strong> {formatDate(email.receivedAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {detectedOtp && (
                <button
                  type="button"
                  onClick={handleCopyOtp}
                  className="px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                  title={t('email.copyOtp', { code: detectedOtp })}
                >
                  <i className="fas fa-key mr-1.5"></i>
                  {copiedOtp ? t('email.otpCopied', { code: detectedOtp }) : detectedOtp}
                </button>
              )}
              {plainTextContent && (
                <button
                  type="button"
                  onClick={handleCopyContent}
                  className="p-2 rounded-md hover:bg-muted text-sm"
                  title={copiedContent ? t('email.contentCopied') : t('email.copyContent')}
                  aria-label={t('email.copyContent')}
                >
                  <i className={`fas ${copiedContent ? 'fa-check text-green-500' : 'fa-copy'}`}></i>
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadEmailAsEml(email)}
                className="p-2 rounded-md hover:bg-muted text-sm"
                title={t('email.downloadEml')}
                aria-label={t('email.downloadEml')}
              >
                <i className="fas fa-download"></i>
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="p-2 rounded-md hover:bg-red-500/15 text-red-500 text-sm"
                title={t('common.delete')}
                aria-label={t('common.delete')}
              >
                <i className="fas fa-trash-alt"></i>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-md hover:bg-muted text-sm"
                title={t('common.close')}
                aria-label={t('common.close')}
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
          </div>

          <hr />

          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium">{t('email.content')}</h3>
              {email.htmlContent && plainTextContent && (
                <div className="inline-flex rounded-md border overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode('html')}
                    className={`px-2.5 py-1 transition-colors ${
                      viewMode === 'html'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background hover:bg-muted'
                    }`}
                  >
                    {t('email.htmlView')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('text')}
                    className={`px-2.5 py-1 transition-colors ${
                      viewMode === 'text'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background hover:bg-muted'
                    }`}
                  >
                    {t('email.textView')}
                  </button>
                </div>
              )}
            </div>

            {email.htmlContent && viewMode === 'html' ? (
              <iframe
                title={email.subject || t('email.content')}
                srcDoc={email.htmlContent}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                className="w-full min-h-[380px] border rounded-md bg-white"
              />
            ) : plainTextContent ? (
              <pre className="whitespace-pre-wrap break-words border rounded-md p-4 bg-card text-card-foreground font-sans text-sm">
                {plainTextContent}
              </pre>
            ) : (
              <p className="text-muted-foreground italic">{t('email.noContent')}</p>
            )}
          </div>

          {email.hasAttachments && (
            <div>
              <h3 className="font-medium mb-2">
                {t('email.attachments')}
                {isLoadingAttachments && (
                  <span className="ml-2 inline-block animate-spin h-4 w-4 border-b-2 border-primary rounded-full"></span>
                )}
              </h3>

              {attachments.length > 0 ? (
                <div className="space-y-3">
                  {attachments.map(attachment => (
                    <div
                      key={attachment.id}
                      className="border rounded-md p-3 bg-card text-card-foreground"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex items-center space-x-3 min-w-0">
                          <i
                            className={`fas ${getFileIcon(attachment.mimeType)} text-primary text-lg`}
                          ></i>
                          <div className="min-w-0">
                            <p className="font-medium truncate">{attachment.filename}</p>
                            <p className="text-xs text-muted-foreground">
                              {formatFileSize(attachment.size)}
                            </p>
                          </div>
                        </div>
                        <a
                          href={getAttachmentUrl(attachment.id, 'download')}
                          download={attachment.filename}
                          className="shrink-0 px-3 py-1 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t('email.download')}
                        </a>
                      </div>

                      {renderAttachmentPreview(attachment)}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground italic">{t('email.noAttachments')}</p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">{t('email.notFound')}</p>
        </div>
      )}
    </div>
  );
};

export default EmailDetail;
