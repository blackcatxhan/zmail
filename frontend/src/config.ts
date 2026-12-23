// Configuration for email domain and API base URL

export const EMAIL_DOMAIN = import.meta.env.VITE_EMAIL_DOMAIN || 'example.com';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export const DEFAULT_AUTO_REFRESH = false;
export const AUTO_REFRESH_INTERVAL = 10000; // 10 seconds
