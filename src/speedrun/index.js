// ============================================================
// YIHOU SPEEDRUN · STATIC PAGE ANIMATIONS & DATA
// ============================================================

(function () {
  "use strict";

  // ---------- 1. 卡片入场动画（IntersectionObserver） ----------
  function initCardReveal() {
    const cards = document.querySelectorAll(".fixed-card");
    if (!cards.length) return;

    if (!("IntersectionObserver" in window)) {
      cards.forEach((card) => card.classList.add("visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
          }
        });
      },
      { threshold: 0.25 },
    );

    cards.forEach((card) => observer.observe(card));
  }

  // ---------- 2. 加载世界纪录 ----------

  // ---------- 2. 加载现有记录 ----------

  async function loadWorldRecords() {
    const tbody = document.getElementById("wrTableBody");
    const scrollContent = document.getElementById("wrScrollContent");
    const scrollThumb = document.getElementById("scrollThumb");

    if (!tbody || !scrollContent) {
      console.error("[Index] 找不到记录表格 DOM");
      return;
    }

    const base = (window.XIGEM && window.XIGEM.BASE) || "/";

    try {
      const response = await fetch(base + "api/speedrun/runs", {
        credentials: "same-origin",
        cache: "no-store",
      });

      let data = null;

      try {
        data = await response.json();
      } catch (error) {
        throw new Error(
          `服务器返回了无法解析的 JSON（HTTP ${response.status}）`,
        );
      }

      if (!response.ok) {
        throw new Error(
          data?.error || data?.notice || `HTTP ${response.status}`,
        );
      }

      if (!data.success || !Array.isArray(data.games)) {
        throw new Error(
          data.error || data.notice || "服务器返回的数据格式不正确",
        );
      }

      const rows = [];
      const gameErrors = [];

      // 与 runlist 页面保持一致
      function getStatus(run) {
        const status = run.status;

        if (status && typeof status === "object") {
          return String(status.status || "").toLowerCase();
        }

        return String(status || "").toLowerCase();
      }

      function getRank(run) {
        const value = Number(run.Rank ?? run.place);

        if (!Number.isFinite(value) || value < 1) {
          return null;
        }

        return value;
      }

      function getDateTimestamp(run) {
        const date = run.Date || run.date || null;

        if (!date) return 0;

        const timestamp = new Date(date).getTime();

        return Number.isFinite(timestamp) ? timestamp : 0;
      }

      function getRecordPriority(run) {
        const rank = run.rank;

        if (rank === 1) return 0;
        if (rank !== null) return 1;

        return 2;
      }

      // 整理全部已审核记录
      for (const game of data.games) {
        if (game.error) {
          gameErrors.push(`${game.name || "未知游戏"}：${game.error}`);

          continue;
        }

        const isSilksong = /Silksong/i.test(game.name || "");

        const icon = isSilksong
          ? "/src/speedrun/hks.ico"
          : "/src/speedrun/hk.ico";

        const fallbackLetter = (game.name || "?").charAt(0).toUpperCase();

        for (const category of game.categories || []) {
          for (const run of category.runs || []) {
            // 与 runlist 一样，只显示已通过审核的成绩
            if (getStatus(run) !== "verified") {
              continue;
            }

            const videoUrl =
              run.VideoURL ||
              (Array.isArray(run.Video) && run.Video[0] && run.Video[0].uri) ||
              null;

            rows.push({
              gameName: game.name,
              categoryName: category.name,
              icon,
              fallbackLetter,

              rank: getRank(run),

              time: run.LRT || "—",
              date: run.Date || "—",
              timestamp: getDateTimestamp(run),

              videoUrl,
            });
          }
        }
      }

      // runlist 默认排序：
      // WR → PB → Old
      // 同类：世界排名升序
      // 排名相同：上传日期降序
      rows.sort((a, b) => {
        const priorityA = getRecordPriority(a);
        const priorityB = getRecordPriority(b);

        if (priorityA !== priorityB) {
          return priorityA - priorityB;
        }

        if (a.rank !== b.rank) {
          if (a.rank === null) return 1;
          if (b.rank === null) return -1;

          return a.rank - b.rank;
        }

        return b.timestamp - a.timestamp;
      });

      const notices = [];

      if (data.stale && data.notice) {
        notices.push(data.notice);
      }

      if (data.stale && data.error) {
        notices.push(data.error);
      }

      notices.push(...gameErrors);

      // 排名徽章
      function renderRank(rank) {
        if (rank === null) {
          return `
            <span class="wr-rank-badge normal">—</span>
          `;
        }

        if (rank === 1) {
          return `
            <span class="wr-rank-badge medal-1">1</span>
          `;
        }

        if (rank === 2) {
          return `
            <span class="wr-rank-badge medal-2">2</span>
          `;
        }

        if (rank === 3) {
          return `
            <span class="wr-rank-badge medal-3">3</span>
          `;
        }

        return `
          <span class="wr-rank-badge normal">${rank}</span>
        `;
      }

      // 生成记录行
      function renderRow(row) {
        const playBtn = row.videoUrl
          ? `
            <a
              class="btn-play"
              href="${escapeHtml(row.videoUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="播放"
            ></a>
          `
          : `
            <span class="text-muted" style="font-size:12px;">—</span>
          `;

        return `
          <tr data-record-row="true">
            <td class="wr-rank-cell">
              ${renderRank(row.rank)}
            </td>

            <td>
              <div class="game-cell">
                <img
                  class="game-icon"
                  src="${row.icon}"
                  alt=""
                  onerror="this.outerHTML='<span class=\\\\'game-icon\\\\' style=\\\\'display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:var(--color-blurple);\\\\'>${row.fallbackLetter}</span>'"
                >
                <span>${escapeHtml(row.gameName)}</span>
                <span
                  class="badge badge-ready"
                  style="font-size:10px;padding:2px 8px;"
                >${escapeHtml(row.categoryName)}</span>
              </div>
            </td>

            <td class="wr-time">
              ${escapeHtml(row.time)}
            </td>

            <td class="text-muted">
              ${escapeHtml(row.date)}
            </td>

            <td style="text-align:center;">
              ${playBtn}
            </td>
          </tr>
        `;
      }

      // 根据当前可用高度限制显示数量
      function fitRowsToViewport() {
        const availableHeight = scrollContent.clientHeight;

        const table = tbody.closest("table");

        if (!availableHeight || !table) return;

        const spacing = window
          .getComputedStyle(table)
          .borderSpacing.split(/\s+/)
          .map((value) => parseFloat(value) || 0);

        const rowGap = spacing.length > 1 ? spacing[1] : spacing[0];

        let usedHeight = rowGap;
        let reachedLimit = false;

        const tableRows = Array.from(tbody.children);

        for (const row of tableRows) {
          if (reachedLimit && row.dataset.recordRow === "true") {
            row.remove();
            continue;
          }

          const rowHeight = row.getBoundingClientRect().height;

          if (
            row.dataset.recordRow === "true" &&
            usedHeight + rowHeight + rowGap > availableHeight
          ) {
            reachedLimit = true;
            row.remove();
            continue;
          }

          usedHeight += rowHeight + rowGap;
        }

        scrollContent.scrollTop = 0;

        initCustomScrollbar(scrollContent, scrollThumb);
      }

      // 渲染全部候选记录，再按实际尺寸裁剪
      function renderTable() {
        const noticeHtml = notices.length
          ? `
            <tr data-notice-row="true">
              <td
                colspan="5"
                class="text-muted text-center"
                style="padding:10px;word-break:break-word;"
              >
                ${escapeHtml(notices.join("；"))}
              </td>
            </tr>
          `
          : "";

        if (!rows.length) {
          const message = notices.length
            ? notices.join("；")
            : "暂无可展示的记录";

          tbody.innerHTML = `
            <tr>
              <td
                colspan="5"
                class="text-muted text-center"
                style="padding:32px;word-break:break-word;"
              >
                ${escapeHtml(message)}
              </td>
            </tr>
          `;

          initCustomScrollbar(scrollContent, scrollThumb);
          return;
        }

        tbody.innerHTML = noticeHtml + rows.map(renderRow).join("");

        requestAnimationFrame(() => {
          fitRowsToViewport();
        });
      }

      renderTable();

      // 窗口尺寸变化时，重新计算可显示记录数量
      let resizeTimer = null;

      window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);

        resizeTimer = setTimeout(() => {
          renderTable();
        }, 100);
      });
    } catch (error) {
      console.error("[Index] 获取记录失败：", error);

      tbody.innerHTML = `
        <tr>
          <td
            colspan="5"
            class="text-muted text-center"
            style="padding:32px;word-break:break-word;"
          >
            获取 Speedrun.com 数据失败：${escapeHtml(error.message)}
          </td>
        </tr>
      `;
    }
  }

  /* ---------- 3. 自定义滚动条 ----------
  function initCustomScrollbar(contentEl, thumbEl) {
    if (!contentEl || !thumbEl) return;

    // 已经初始化过时，只更新滚动条
    if (contentEl.dataset.scrollbarInitialized === 'true') {
      contentEl.dispatchEvent(new Event('scroll'));
      return;
    }

    contentEl.dataset.scrollbarInitialized = 'true';

    const trackEl = thumbEl.parentElement;

    function update() {
      const { scrollTop, scrollHeight, clientHeight } = contentEl;
      const trackHeight = trackEl.clientHeight;

      if (trackHeight <= 0) return;

      const contentOverflow = scrollHeight - clientHeight;

      if (contentOverflow <= 0) {
        thumbEl.style.height = trackHeight + "px";
        thumbEl.style.transform = "translateY(0px)";
        thumbEl.style.opacity = "0";
        return;
      }

      thumbEl.style.opacity = "1";

      const minThumb = 30;
      const thumbHeight = Math.max(
        minThumb,
        (clientHeight / scrollHeight) * trackHeight,
      );

      const maxScroll = contentOverflow;
      const maxThumbTravel = trackHeight - thumbHeight;
      const ratio = maxScroll > 0 ? scrollTop / maxScroll : 0;

      thumbEl.style.height = thumbHeight + "px";
      thumbEl.style.transform = `translateY(${ratio * maxThumbTravel}px)`;
    }

    contentEl.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);

    // 内容加载后更新
    requestAnimationFrame(update);
    setTimeout(update, 300);
    setTimeout(update, 1000);
  }
  */

  // ---------- 4. 工具 ----------
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---------- 5. 启动 ----------
  function boot() {
    initCardReveal();
    loadWorldRecords();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
