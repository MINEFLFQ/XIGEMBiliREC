// ============================================================
// YIHOU SPEEDRUN · STATIC PAGE ANIMATIONS & DATA
// ============================================================

(function () {
  'use strict';

  // ---------- 1. 卡片入场动画（IntersectionObserver） ----------
  function initCardReveal() {
    const cards = document.querySelectorAll('.fixed-card');
    if (!cards.length) return;

    if (!('IntersectionObserver' in window)) {
      cards.forEach((card) => card.classList.add('visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
          }
        });
      },
      { threshold: 0.25 }
    );

    cards.forEach((card) => observer.observe(card));
  }

  // ---------- 2. 加载世界纪录 ----------

  async function loadWorldRecords() {
    const tbody = document.getElementById('wrTableBody');
    const scrollContent = document.getElementById('wrScrollContent');
    const scrollThumb = document.getElementById('scrollThumb');

    if (!tbody || !scrollContent) {
      console.error('[Index] 找不到世界纪录表格 DOM');
      return;
    }

    const base =
      (window.XIGEM && window.XIGEM.BASE) || '/';

    try {
      const response = await fetch(base + 'api/speedrun/runs', {
        credentials: 'same-origin',
        cache: 'no-store'
      });

      let data = null;

      try {
        data = await response.json();
      } catch (error) {
        throw new Error(
          `服务器返回了无法解析的 JSON（HTTP ${response.status}）`
        );
      }

      if (!response.ok) {
        throw new Error(
          data?.error ||
          data?.notice ||
          `HTTP ${response.status}`
        );
      }

      if (!data.success || !Array.isArray(data.games)) {
        throw new Error(
          data.error ||
          data.notice ||
          '服务器返回的数据格式不正确'
        );
      }

      const rows = [];
      const gameErrors = [];

      for (const game of data.games) {
        if (game.error) {
          gameErrors.push(
            `${game.name || '未知游戏'}：${game.error}`
          );

          continue;
        }

        const isSilksong = /Silksong/i.test(game.name || '');

        const icon = isSilksong
          ? '/src/speedrun/hks.ico'
          : '/src/speedrun/hk.ico';

        const fallbackLetter =
          (game.name || '?').charAt(0).toUpperCase();

        for (const category of game.categories || []) {
          const runs = category.runs || [];

          for (const run of runs) {
            if (run.Rank !== 1) continue;

            const videoUrl =
              run.VideoURL ||
              (
                Array.isArray(run.Video) &&
                run.Video[0] &&
                run.Video[0].uri
              ) ||
              null;

            rows.push({
              gameName: game.name,
              categoryName: category.name,
              icon,
              fallbackLetter,
              time: run.LRT || '—',
              date: run.Date || '—',
              videoUrl
            });
          }
        }
      }

      const notices = [];

      if (data.stale && data.notice) {
        notices.push(data.notice);
      }

      if (data.stale && data.error) {
        notices.push(data.error);
      }

      notices.push(...gameErrors);

      if (!rows.length) {
        const message = notices.length
          ? notices.join('；')
          : '暂无可展示的世界纪录';

        tbody.innerHTML = `
          <tr>
            <td
              colspan="4"
              class="text-muted text-center"
              style="padding:32px;word-break:break-word;"
            >
              ${escapeHtml(message)}
            </td>
          </tr>
        `;

        return;
      }

      const html = rows
        .map((row) => {
          const playBtn = row.videoUrl
            ? `<a class="btn-play" href="${escapeHtml(row.videoUrl)}" target="_blank" rel="noopener noreferrer" aria-label="播放"></a>`
            : `<span class="text-muted" style="font-size:12px;">—</span>`;

          return `
            <tr>
              <td>
                <div class="game-cell">
                  <img
                    class="game-icon"
                    src="${row.icon}"
                    alt=""
                    onerror="this.outerHTML='<span class=\\'game-icon\\' style=\\'display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:var(--color-blurple);\\'>${row.fallbackLetter}</span>'"
                  >
                  <span>${escapeHtml(row.gameName)}</span>
                  <span class="badge badge-ready" style="font-size:10px;padding:2px 8px;">${escapeHtml(row.categoryName)}</span>
                </div>
              </td>
              <td class="wr-time">${escapeHtml(row.time)}</td>
              <td class="text-muted">${escapeHtml(row.date)}</td>
              <td style="text-align:center;">${playBtn}</td>
            </tr>
          `;
        })
        .join('');

      const noticeHtml = notices.length
        ? `
          <tr>
            <td
              colspan="4"
              class="text-muted text-center"
              style="padding:12px;word-break:break-word;"
            >
              ${escapeHtml(notices.join('；'))}
            </td>
          </tr>
        `
        : '';

      tbody.innerHTML = noticeHtml + html;

      initCustomScrollbar(scrollContent, scrollThumb);

    } catch (error) {
      console.error('[Index] 获取世界纪录失败：', error);

      tbody.innerHTML = `
        <tr>
          <td
            colspan="4"
            class="text-muted text-center"
            style="padding:32px;word-break:break-word;"
          >
            获取 Speedrun.com 数据失败：${escapeHtml(error.message)}
          </td>
        </tr>
      `;
    }
  }

  // ---------- 3. 自定义滚动条 ----------
  function initCustomScrollbar(contentEl, thumbEl) {
    if (!contentEl || !thumbEl) return;

    const trackEl = thumbEl.parentElement;

    function update() {
      const { scrollTop, scrollHeight, clientHeight } = contentEl;
      const trackHeight = trackEl.clientHeight;

      if (trackHeight <= 0) return;

      const contentOverflow = scrollHeight - clientHeight;

      if (contentOverflow <= 0) {
        thumbEl.style.height = trackHeight + 'px';
        thumbEl.style.transform = 'translateY(0px)';
        thumbEl.style.opacity = '0';
        return;
      }

      thumbEl.style.opacity = '1';

      const minThumb = 30;
      const thumbHeight = Math.max(
        minThumb,
        (clientHeight / scrollHeight) * trackHeight
      );

      const maxScroll = contentOverflow;
      const maxThumbTravel = trackHeight - thumbHeight;
      const ratio = maxScroll > 0 ? scrollTop / maxScroll : 0;

      thumbEl.style.height = thumbHeight + 'px';
      thumbEl.style.transform = `translateY(${ratio * maxThumbTravel}px)`;
    }

    contentEl.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);

    // 内容加载后更新
    requestAnimationFrame(update);
    setTimeout(update, 300);
    setTimeout(update, 1000);
  }

  // ---------- 4. 工具 ----------
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ---------- 5. 启动 ----------
  function boot() {
    initCardReveal();
    loadWorldRecords();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();