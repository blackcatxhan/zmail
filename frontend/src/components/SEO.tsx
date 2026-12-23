import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

interface SEOProps {
  title?: string;
  description?: string;
  keywords?: string;
  ogImage?: string;
  ogType?: string;
  twitterCard?: string;
  unreadCount?: number;
}

const SEO: React.FC<SEOProps> = ({
  title,
  description,
  keywords,
  ogImage = '/og-image.jpg',
  ogType = 'website',
  twitterCard = 'summary_large_image',
  unreadCount = 0,
}) => {
  const { t } = useTranslation();
  const location = useLocation();

  const resolvedTitle = title || t('seo.title');
  const resolvedDescription = description || t('seo.description');
  const resolvedKeywords = keywords || t('seo.keywords');
  const url = `${window.location.origin}${location.pathname}`;
  const baseTitle = `${resolvedTitle} | ${t('seo.titleSuffix')}`;
  const fullTitle = unreadCount > 0 ? `(${unreadCount}) ${baseTitle}` : baseTitle;

  useEffect(() => {
    document.title = fullTitle;

    const metaTags = {
      description: resolvedDescription,
      keywords: resolvedKeywords,
    };

    const ogTags = {
      'og:title': resolvedTitle,
      'og:description': resolvedDescription,
      'og:url': url,
      'og:type': ogType,
      'og:image': ogImage,
    };

    const twitterTags = {
      'twitter:title': resolvedTitle,
      'twitter:description': resolvedDescription,
      'twitter:url': url,
      'twitter:card': twitterCard,
      'twitter:image': ogImage,
    };

    Object.entries(metaTags).forEach(([name, content]) => {
      const element = document.querySelector(`meta[name="${name}"]`);
      if (element) {
        element.setAttribute('content', content);
      }
    });

    Object.entries(ogTags).forEach(([property, content]) => {
      const element = document.querySelector(`meta[property="${property}"]`);
      if (element) {
        element.setAttribute('content', content);
      }
    });

    Object.entries(twitterTags).forEach(([property, content]) => {
      const element = document.querySelector(`meta[property="${property}"]`);
      if (element) {
        element.setAttribute('content', content);
      }
    });

    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (canonicalLink) {
      canonicalLink.setAttribute('href', url);
    }
  }, [fullTitle, resolvedDescription, resolvedKeywords, url, resolvedTitle, ogType, ogImage, twitterCard]);

  return null;
};

export default SEO;
