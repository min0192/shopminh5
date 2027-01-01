import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, ensureCsrfToken } from '../lib/api';

export interface User {
  id: number;
  username: string;
  email: string;
  balance: number;
  commission_balance: number;
  role: 'member' | 'ctv' | 'admin';
  ref_code: string;
  status: 'active' | 'locked';
  created_at: string;
}

export interface ThemeConfig {
  theme: 'light' | 'dark' | 'semi-dark';
  rtl: boolean;
  contentWidth: 'boxed' | 'full';
  menuLayout: 'horizontal' | 'vertical';
  menuCollapsed: boolean;
  menuHidden: boolean;
  navbarType: 'floating' | 'sticky' | 'static' | 'hidden';
  footerType: 'static' | 'sticky' | 'hidden';
  grayscale: boolean;
  primaryColor: string;
  secondaryColor: string;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  user: User | null;
  authReady: boolean;
  settings: Record<string, string>;
  turnstileSiteKey: string;
  loading: boolean;
  setLoading: (v: boolean) => void;
  refreshAuth: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  authModal: 'login' | 'register' | null;
  openAuthModal: (mode: 'login' | 'register' | null) => void;
  themeConfig: ThemeConfig;
  updateThemeConfig: (patch: Partial<ThemeConfig>) => void;
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], text: string) => void;
  logout: () => Promise<void>;
}

const DEFAULT_THEME: ThemeConfig = {
  theme: 'light',
  rtl: false,
  contentWidth: 'boxed',
  menuLayout: 'horizontal',
  menuCollapsed: false,
  menuHidden: false,
  navbarType: 'floating',
  footerType: 'static',
  grayscale: false,
  primaryColor: '#0944f6',
  secondaryColor: '#8b5cf6',
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [authModal, setAuthModal] = useState<'login' | 'register' | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(() => {
    try {
      const saved = localStorage.getItem('nexus_theme_config');
      return saved ? { ...DEFAULT_THEME, ...JSON.parse(saved) } : DEFAULT_THEME;
    } catch {
      return DEFAULT_THEME;
    }
  });

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: User | null }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: Record<string, string>; turnstileSiteKey?: string }>('/api/store/home');
      setSettings(res.settings);
      if (typeof res.turnstileSiteKey === 'string') {
        setTurnstileSiteKey(res.turnstileSiteKey);
      }
      if (res.settings.shop_name) {
        document.title = `${res.settings.shop_name} - Shop Tài Khoản Game & Túi Mù Tự Động`;
      }
    } catch {
      // ignore initial error
    }
  }, []);

  useEffect(() => {
    ensureCsrfToken().catch(() => {});
    refreshAuth();
    refreshSettings();
  }, [refreshAuth, refreshSettings]);

  // Apply Dashcode theme classes to <html>
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('light', 'dark', 'semi-dark', 'grayscale-mode');
    if (themeConfig.theme === 'dark') {
      html.classList.add('dark');
    } else if (themeConfig.theme === 'semi-dark') {
      html.classList.add('light', 'semi-dark');
    } else {
      html.classList.add('light');
    }
    if (themeConfig.grayscale) {
      html.classList.add('grayscale-mode');
    }
    html.setAttribute('dir', themeConfig.rtl ? 'rtl' : 'ltr');

    const pColor = themeConfig.primaryColor || settings.primary_color || '#0944f6';
    const sColor = themeConfig.secondaryColor || settings.secondary_color || '#8b5cf6';
    html.style.setProperty('--primary-color', pColor);
    html.style.setProperty('--secondary-color', sColor);

    localStorage.setItem('nexus_theme_config', JSON.stringify(themeConfig));
  }, [themeConfig, settings.primary_color, settings.secondary_color]);

  const updateThemeConfig = useCallback((patch: Partial<ThemeConfig>) => {
    setThemeConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    pushToast('info', 'Đã đăng xuất khỏi tài khoản.');
  }, [pushToast]);

  return (
    <AppContext.Provider
      value={{
        user,
        authReady,
        settings,
        turnstileSiteKey,
        loading,
        setLoading,
        refreshAuth,
        refreshSettings,
        authModal,
        openAuthModal: setAuthModal,
        themeConfig,
        updateThemeConfig,
        toasts,
        pushToast,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
