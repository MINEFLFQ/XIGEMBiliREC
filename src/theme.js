// ============================================================
// YIHOU CLIP GROUP
// Speedrun Website Theme JS
// ============================================================

(function () {
  'use strict';

  const STORAGE_KEY = 'yihou-clip-theme';
  const DEFAULT_THEME = 'dark';

  // ---------- 主题 ----------

  function getStoredTheme() {
    try {
      const theme = localStorage.getItem(STORAGE_KEY);

      if (theme === 'light' || theme === 'dark') {
        return theme;
      }
    } catch (error) {
      // 浏览器禁用 localStorage 时使用默认主题
    }

    return DEFAULT_THEME;
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      // 不影响页面正常使用
    }
  }

  function applyTheme(theme) {
    if (theme !== 'light' && theme !== 'dark') {
      theme = DEFAULT_THEME;
    }

    document.documentElement.setAttribute('data-theme', theme);

    const button = document.querySelector('.theme-toggle');

    if (button) {
      button.textContent = theme === 'dark' ? '☀' : '☾';

      button.setAttribute(
        'aria-label',
        theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'
      );

      button.setAttribute(
        'title',
        theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'
      );
    }
  }

  function toggleTheme() {
    const current =
      document.documentElement.getAttribute('data-theme') ||
      DEFAULT_THEME;

    const next = current === 'dark' ? 'light' : 'dark';

    applyTheme(next);
    saveTheme(next);
  }

  // ---------- 页内导航 ----------

  function initNavigation() {
    const links = document.querySelectorAll('.main-nav a[href^="#"]');

    links.forEach(link => {
      link.addEventListener('click', event => {
        const targetId = link.getAttribute('href');

        if (!targetId || targetId === '#') {
          return;
        }

        const target = document.querySelector(targetId);

        if (!target) {
          return;
        }

        event.preventDefault();

        target.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });

        history.replaceState(null, '', targetId);
      });
    });
  }

  // ---------- 外部链接安全 ----------

  function secureExternalLinks() {
    document.querySelectorAll('a[target="_blank"]').forEach(link => {
      link.setAttribute('rel', 'noopener noreferrer');
    });
  }

  // ---------- 图片错误处理 ----------

  function initImages() {
    document.querySelectorAll('img').forEach(image => {
      image.addEventListener('error', () => {
        image.style.display = 'none';
      });
    });
  }

  // ---------- 初始化 ----------

  function boot() {
    applyTheme(getStoredTheme());

    const themeButton = document.querySelector('.theme-toggle');

    if (themeButton) {
      themeButton.addEventListener('click', toggleTheme);
    }

    initNavigation();
    secureExternalLinks();
    initImages();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();