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

  // ---------- 2. 加载现有记录 ----------

  async function loadWorldRecords() {
    const tbody = document.getElementById("wrTableBody");

    if (!tbody) {
      console.error("[Index] 找不到记录表格 DOM");
      return;
    }

    const base = (window.XIGEM && window.XIGEM.BASE) || "/";

    try {
      const response = await fetch(base + "api/speedrun/runs", {
        credentials: "same-origin",
        cache: "no-store",
      });

      let data;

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

      // 与 runlist 保持一致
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
        if (run.rank === 1) return 0;
        if (run.rank !== null) return 1;

        return 2;
      }

      // 整理全部已审核记录
      for (const game of data.games) {
        if (game.error) continue;

        const gameName = game.name || "Unknown";

        const icon = /Silksong/i.test(gameName)
          ? "/src/speedrun/hks.ico"
          : "/src/speedrun/hk.ico";

        for (const category of game.categories || []) {
          for (const run of category.runs || []) {
            if (getStatus(run) !== "verified") {
              continue;
            }

            rows.push({
              id: run.id || "",
              gameName,
              categoryName: category.name || "Unknown",
              icon,

              rank: getRank(run),

              time: run.LRT || "—",
              date: run.Date || "—",
              timestamp: getDateTimestamp(run),
            });
          }
        }
      }

      // 与 runlist 的默认排序完全一致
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

      // 金银铜排名徽章
      function renderRank(rank) {
        if (rank === 1) {
          return '<span class="wr-rank-badge medal-1">1</span>';
        }

        if (rank === 2) {
          return '<span class="wr-rank-badge medal-2">2</span>';
        }

        if (rank === 3) {
          return '<span class="wr-rank-badge medal-3">3</span>';
        }

        if (rank === null) {
          return '<span class="wr-rank-badge normal">—</span>';
        }

        return `<span class="wr-rank-badge normal">${rank}</span>`;
      }

      // 生成记录行
      function renderRow(row) {
        const runId = encodeURIComponent(row.id);

        return `
          <tr>
            <td class="wr-rank-cell">
              ${renderRank(row.rank)}
            </td>

            <td>
              <div class="game-cell">
                <img
                  class="game-icon"
                  src="${row.icon}"
                  alt=""
                  onerror="this.style.display='none'"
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
              <a
                class="btn-play"
                href="/runvideo?id=${runId}"
                aria-label="播放这条速通记录"
                title="播放这条速通记录"
              ></a>
            </td>
          </tr>
        `;
      }

      // 只显示默认排序后的前 6 条
      const displayRows = rows.slice(0, 6);

      const hasMoreRecords = rows.length > 6;

      if (!displayRows.length) {
        tbody.innerHTML = `
          <tr>
            <td
              colspan="5"
              class="text-muted text-center"
              style="padding:32px;"
            >
              暂无可展示的记录
            </td>
          </tr>
        `;

        return;
      }

      tbody.innerHTML =
        displayRows.map(renderRow).join("") +
        (hasMoreRecords
          ? `
      <tr class="wr-more-row">
        <td colspan="5" class="wr-more-cell">···</td>
      </tr>
    `
          : "");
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

  // ---------- 3. 工具 ----------
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---------- 4. 启动 ----------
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
