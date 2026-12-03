
/* ============================================================
   XIGEMBiliREC · SPEEDRUN
   Theme Controller
   ============================================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'xigem-theme';
  const DEFAULT_THEME = 'light';

  function getTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);

      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch (error) {}

    return DEFAULT_THEME;
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {}
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);

    const button = document.getElementById('themeToggle');

    if (button) {
      const isDark = theme === 'dark';

      button.textContent = isDark ? '☀' : '☾';
      button.setAttribute(
        'aria-label',
        isDark ? '切换到浅色主题' : '切换到深色主题'
      );
      button.setAttribute('aria-pressed', String(isDark));
    }
  }

  function toggleTheme() {
    const current =
      document.documentElement.getAttribute('data-theme') ||
      DEFAULT_THEME;

    const next = current === 'dark' ? 'light' : 'dark';

    saveTheme(next);
    applyTheme(next);
  }

  // 首次加载时立即应用主题
  applyTheme(getTheme());

  function init() {
    applyTheme(getTheme());

    const button = document.getElementById('themeToggle');

    if (button) {
      button.addEventListener('click', toggleTheme);
    }

    // 监听其他页面对同一主题设置的修改
    window.addEventListener('storage', event => {
      if (event.key === STORAGE_KEY) {
        applyTheme(getTheme());
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
