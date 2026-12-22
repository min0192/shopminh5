import React, { useState } from 'react';
import { Settings, X, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';

const COLOR_PRESETS = [
  { label: 'Xanh Royal', primary: '#0944f6', secondary: '#8b5cf6' },
  { label: 'Tím Neon', primary: '#7c3aed', secondary: '#ec4899' },
  { label: 'Ngọc Lục', primary: '#059669', secondary: '#06b6d4' },
  { label: 'Đỏ Crimson', primary: '#dc2626', secondary: '#f59e0b' },
  { label: 'Cam Cyber', primary: '#ea580c', secondary: '#eab308' },
];

export const ThemeCustomizer: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { themeConfig, updateThemeConfig } = useApp();

  return (
    <>
      {/* Middle-Right Settings Tab */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Tùy chỉnh giao diện"
        className="fixed right-0 top-1/2 -translate-y-1/2 z-40 bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-3 rounded-l-lg shadow-xl border border-r-0 border-slate-700 flex flex-col items-center gap-1.5 transition-transform hover:-translate-x-0.5 cursor-pointer"
      >
        <Settings className="w-4 h-4 animate-spin" style={{ animationDuration: '6s' }} />
        <span className="text-[11px] font-nav tracking-wider [writing-mode:vertical-rl]">
          Settings
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end"
          onClick={() => setOpen(false)}
        >
          <aside
            className="w-80 max-w-[90vw] h-full bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col font-body"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold font-nav">Theme Customizer</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tùy chỉnh & xem trước theo thời gian thực
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6 text-sm">
              {/* Theme Mode */}
              <div>
                <div className="font-semibold mb-2.5 text-slate-700 dark:text-slate-200">
                  Theme (Giao diện)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'light', label: 'Sáng' },
                    { id: 'dark', label: 'Tối' },
                    { id: 'semi-dark', label: 'Semi Dark' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer text-xs font-semibold transition ${
                        themeConfig.theme === opt.id
                          ? 'border-[var(--primary-color)] bg-blue-50/70 dark:bg-blue-950/50 text-[var(--primary-color)]'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="theme"
                        checked={themeConfig.theme === opt.id}
                        onChange={() =>
                          updateThemeConfig({ theme: opt.id as 'light' | 'dark' | 'semi-dark' })
                        }
                        className="accent-[var(--primary-color)]"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Primary Accent */}
              <div>
                <div className="font-semibold mb-2.5 text-slate-700 dark:text-slate-200">
                  Màu chủ đạo
                </div>
                <div className="flex items-center gap-2.5">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c.primary}
                      type="button"
                      title={c.label}
                      onClick={() =>
                        updateThemeConfig({ primaryColor: c.primary, secondaryColor: c.secondary })
                      }
                      className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer ${
                        themeConfig.primaryColor === c.primary
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent'
                      }`}
                      style={{
                        background: `linear-gradient(135deg, ${c.primary}, ${c.secondary})`,
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* RTL Toggle */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="font-semibold">RTL (Phải sang trái)</span>
                <button
                  type="button"
                  onClick={() => updateThemeConfig({ rtl: !themeConfig.rtl })}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                    themeConfig.rtl ? 'bg-[var(--primary-color)]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      themeConfig.rtl ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Content Width */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="font-semibold mb-2">Độ rộng nội dung</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'full', label: 'Full Width' },
                    { id: 'boxed', label: 'Boxed' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer text-xs font-medium"
                    >
                      <input
                        type="radio"
                        name="contentWidth"
                        checked={themeConfig.contentWidth === opt.id}
                        onChange={() => updateThemeConfig({ contentWidth: opt.id as 'full' | 'boxed' })}
                        className="accent-[var(--primary-color)]"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Menu Layout */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="font-semibold">Kiểu Menu</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'vertical', label: 'Menu dọc' },
                    { id: 'horizontal', label: 'Menu ngang' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer text-xs font-medium"
                    >
                      <input
                        type="radio"
                        name="menuLayout"
                        checked={themeConfig.menuLayout === opt.id}
                        onChange={() =>
                          updateThemeConfig({ menuLayout: opt.id as 'vertical' | 'horizontal' })
                        }
                        className="accent-[var(--primary-color)]"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>

                {themeConfig.menuLayout === 'vertical' && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium">Thu gọn menu</span>
                      <button
                        type="button"
                        onClick={() => updateThemeConfig({ menuCollapsed: !themeConfig.menuCollapsed })}
                        className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                          themeConfig.menuCollapsed
                            ? 'bg-[var(--primary-color)]'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                            themeConfig.menuCollapsed ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium">Ẩn menu</span>
                      <button
                        type="button"
                        onClick={() => updateThemeConfig({ menuHidden: !themeConfig.menuHidden })}
                        className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                          themeConfig.menuHidden
                            ? 'bg-[var(--primary-color)]'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                            themeConfig.menuHidden ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Navbar Type */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="font-semibold mb-2">Kiểu Navbar</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'floating', label: 'Floating' },
                    { id: 'sticky', label: 'Sticky' },
                    { id: 'static', label: 'Static' },
                    { id: 'hidden', label: 'Hidden' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer text-xs font-medium"
                    >
                      <input
                        type="radio"
                        name="navbarType"
                        checked={themeConfig.navbarType === opt.id}
                        onChange={() =>
                          updateThemeConfig({
                            navbarType: opt.id as 'floating' | 'sticky' | 'static' | 'hidden',
                          })
                        }
                        className="accent-[var(--primary-color)]"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Footer Type */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="font-semibold mb-2">Kiểu Footer</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'sticky', label: 'Sticky' },
                    { id: 'static', label: 'Static' },
                    { id: 'hidden', label: 'Hidden' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer text-xs font-medium"
                    >
                      <input
                        type="radio"
                        name="footerType"
                        checked={themeConfig.footerType === opt.id}
                        onChange={() =>
                          updateThemeConfig({ footerType: opt.id as 'sticky' | 'static' | 'hidden' })
                        }
                        className="accent-[var(--primary-color)]"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  updateThemeConfig({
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
                  })
                }
                className="w-full py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Khôi phục mặc định
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
