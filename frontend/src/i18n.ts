import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import vi from '../i18n/locales/vi.json';
import en from '../i18n/locales/en.json';
import zhCN from '../i18n/locales/zh-CN.json';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      vi: {
        translation: vi,
      },
      en: {
        translation: en,
      },
      'zh-CN': {
        translation: zhCN,
      },
    },
    fallbackLng: 'vi',
    supportedLngs: ['vi', 'en', 'zh-CN'],
    debug: import.meta.env.MODE === 'development',
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['localStorage', 'querystring'],
      caches: ['localStorage'],
    },
  });

const syncDocumentLang = (lng: string) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng || 'vi';
  }
};

syncDocumentLang(i18n.resolvedLanguage || i18n.language || 'vi');
i18n.on('languageChanged', syncDocumentLang);

export default i18n;
