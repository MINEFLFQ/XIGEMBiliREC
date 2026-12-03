
'use strict';

const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

// ============================================================
// 1. 基础配置
// ============================================================

const ROOT = path.resolve(__dirname, '..');

const STATIC_DIR = path.join(ROOT, 'static');

const CONFIG_DIR = path.join(ROOT, 'config', 'speedrun');

const CACHE_FILE = path.join(CONFIG_DIR, 'runlist.json');

const API_BASE = 'https://www.speedrun.com/api/v1';

// Speedrun.com 用户名
const SPEEDRUN_USER = process.env.SPEEDRUN_USER || 'Yihou';

// 需要展示的游戏
const SPEEDRUN_GAMES = [
  {
    name: 'Hollow Knight',
    searchName: 'Hollow Knight'
  },
  {
    name: 'Hollow Knight: Silksong',
    searchName: 'Hollow Knight: Silksong'
  }
];

// 缓存有效期：30 分钟
const CACHE_TTL = 30 * 60 * 1000;

// API 请求超时：15 秒
const REQUEST_TIMEOUT = 15000;

// 分页数量
const API_PAGE_SIZE = 200;

// 最多获取 10000 条个人最佳记录
const MAX_RUNS = 10000;

// 同时获取分类变量的最大并发数
const VARIABLE_CONCURRENCY = 5;

// 手动刷新最短间隔：60 秒
const MANUAL_REFRESH_INTERVAL = 60 * 1000;

// 网络繁忙时的提示
const STALE_MESSAGE = '网络繁忙，以下的记录可能并非最新记录';

// ============================================================
// 2. 缓存初始化
// ============================================================

let cacheData = null;

let cacheTime = 0;

let refreshPromise = null;

let lastManualRefreshTime = 0;

// 创建初始缓存结构
function createEmptyCache() {
  return {
    schemaVersion: 1,

    player: {
      name: SPEEDRUN_USER,
      weblink: `https://www.speedrun.com/user/${encodeURIComponent(SPEEDRUN_USER)}`
    },

    games: [],

    updatedAt: null,

    cacheUpdatedAt: null
  };
}

// 判断缓存中是否至少存在一条有效成绩
function hasAnyRuns(data) {
  if (!data || !Array.isArray(data.games)) {
    return false;
  }

  return data.games.some(game => {
    return Array.isArray(game.categories) &&
      game.categories.some(category => {
        return Array.isArray(category.runs) &&
          category.runs.length > 0;
      });
  });
}

// 确保缓存目录和文件存在
function initCache() {
  fs.mkdirSync(CONFIG_DIR, {
    recursive: true
  });

  if (!fs.existsSync(CACHE_FILE)) {
    fs.writeFileSync(
      CACHE_FILE,
      JSON.stringify(createEmptyCache(), null, 2),
      'utf8'
    );
  }

  try {
    const content = fs.readFileSync(CACHE_FILE, 'utf8');

    const parsed = JSON.parse(content);

    if (
      parsed &&
      parsed.schemaVersion === 1 &&
      Array.isArray(parsed.games)
    ) {
      cacheData = parsed;

      cacheTime = parsed.cacheUpdatedAt
        ? new Date(parsed.cacheUpdatedAt).getTime()
        : 0;

      if (!Number.isFinite(cacheTime)) {
        cacheTime = 0;
      }

      return;
    }

    console.error('[Speedrun] 缓存文件结构不正确，重新初始化');

  } catch (error) {
    console.error(
      `[Speedrun] 读取缓存失败：${error.message}`
    );
  }

  cacheData = createEmptyCache();

  cacheTime = 0;

  saveCacheToDisk(cacheData);
}

// 原子写入缓存，避免写入过程中损坏 JSON
function saveCacheToDisk(data) {
  const tempFile = `${CACHE_FILE}.tmp`;

  try {
    fs.mkdirSync(CONFIG_DIR, {
      recursive: true
    });

    fs.writeFileSync(
      tempFile,
      JSON.stringify(data, null, 2),
      'utf8'
    );

    fs.renameSync(tempFile, CACHE_FILE);

  } catch (error) {
    console.error(
      `[Speedrun] 保存缓存失败：${error.message}`
    );

    try {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    } catch (_) {
      // 忽略临时文件清理错误
    }

    throw error;
  }
}

// 模块加载时立即初始化缓存
initCache();

// ============================================================
// 3. 通用工具
// ============================================================

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getDisplayName(item) {
  return (
    item?.names?.international ||
    item?.name ||
    ''
  );
}

function isValidArray(value) {
  return Array.isArray(value);
}

// ============================================================
// 4. Speedrun.com API 请求
// ============================================================


async function apiGet(endpoint, params = {}) {
    let lastError = null;

    const requestUrl = `${API_BASE}${endpoint}`;

    // 最多请求两次
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            console.log(
                `[Speedrun] API 请求：${requestUrl}`,
                params
            );

            const response = await axios.get(
                requestUrl,
                {
                    params,

                    timeout: REQUEST_TIMEOUT,

                    headers: {
                        'User-Agent': 'XIGEMBiliREC-Speedrun/1.0',
                        'Accept': 'application/json'
                    }
                }
            );

            if (
                !response.data ||
                !Object.prototype.hasOwnProperty.call(
                    response.data,
                    'data'
                )
            ) {
                throw new Error(
                    `API 返回的数据格式不正确：${requestUrl}`
                );
            }

            console.log(
                `[Speedrun] API 请求成功：${requestUrl}`
            );

            return response.data;

        } catch (error) {
            lastError = error;

            const status = error.response?.status;
            const errorCode = error.code || 'UNKNOWN';

            const responseBody = error.response?.data;

            console.error(
                `[Speedrun] API 请求失败`,
                {
                    url: requestUrl,
                    params,
                    attempt: attempt + 1,
                    status: status || null,
                    code: errorCode,
                    message: error.message,
                    response: responseBody
                        ? JSON.stringify(responseBody).slice(0, 1000)
                        : null
                }
            );

            const retryable =
                !status ||
                status === 429 ||
                status >= 500;

            if (!retryable || attempt === 1) {
                break;
            }

            let retryDelay = 1000;

            const retryAfter = error.response?.headers?.['retry-after'];

            if (retryAfter) {
                const seconds = Number(retryAfter);

                if (Number.isFinite(seconds) && seconds > 0) {
                    retryDelay = seconds * 1000;
                }
            }

            console.warn(
                `[Speedrun] ${retryDelay}ms 后重试 API 请求`
            );

            await sleep(retryDelay);
        }
    }

    const status = lastError?.response?.status;

    const finalError = new Error(
        status
            ? `Speedrun.com API 请求失败（HTTP ${status}）：${lastError.message}`
            : `Speedrun.com API 网络请求失败（${lastError?.code || 'UNKNOWN'}）：${lastError?.message || '未知错误'}`
    );

    finalError.status = status || null;
    finalError.code = lastError?.code || null;
    finalError.originalError = lastError;

    throw finalError;
}

// ============================================================
// 5. 获取 Speedrun.com 用户信息
// ============================================================


async function findUser() {
    console.log(
        `[Speedrun] 正在查询用户：${SPEEDRUN_USER}`
    );

    const result = await apiGet(
        `/users/${encodeURIComponent(SPEEDRUN_USER)}`
    );

    const user = result.data;

    if (
        !user ||
        Array.isArray(user) ||
        !user.id
    ) {
        throw new Error(
            `Speedrun.com 用户查询结果无效：${SPEEDRUN_USER}`
        );
    }

    console.log(
        `[Speedrun] 用户查询成功：${getDisplayName(user)}（${user.id}）`
    );

    return user;
}

// ============================================================
// 6. 查找游戏
// ============================================================

async function findGame(gameName) {
  const result = await apiGet('/games', {
    name: gameName,
    max: 20
  });

  const games = isValidArray(result.data)
    ? result.data
    : [];

  const target = gameName.toLowerCase();

  const game = games.find(item => {
    return getDisplayName(item).toLowerCase() === target;
  });

  if (!game) {
    throw new Error(
      `Speedrun.com 找不到游戏：${gameName}`
    );
  }

  return game;
}

// ============================================================
// 7. 获取个人最佳成绩
// ============================================================


async function getPersonalBests(userId, gameId) {
  if (!userId || !gameId) {
    throw new Error(
      '获取个人最佳成绩失败：userId 或 gameId 为空'
    );
  }

  const allRuns = [];

  let offset = 0;

  while (true) {
    console.log(
      `[Speedrun] 正在获取个人最佳成绩：game=${gameId}，offset=${offset}`
    );

    const result = await apiGet(
      `/users/${encodeURIComponent(userId)}/personal-bests`,
      {
        game: gameId,
        embed: 'game,category',
        max: API_PAGE_SIZE,
        offset
      }
    );

    if (!Array.isArray(result.data)) {
      throw new Error(
        `个人最佳成绩接口返回格式错误：game=${gameId}`
      );
    }

    const runs = result.data;

    allRuns.push(...runs);

    console.log(
      `[Speedrun] 本页获取 ${runs.length} 条，累计 ${allRuns.length} 条`
    );

    if (runs.length < API_PAGE_SIZE) {
      break;
    }

    offset += API_PAGE_SIZE;

    if (offset >= MAX_RUNS) {
      console.warn(
        `[Speedrun] ${gameId} 成绩达到最大分页限制 ${MAX_RUNS}`
      );

      break;
    }
  }

  console.log(
    `[Speedrun] 个人最佳成绩获取完成：game=${gameId}，总计 ${allRuns.length} 条`
  );

  return allRuns;
}

// ============================================================
// 8. 获取分类变量
// ============================================================

async function getCategoryVariables(categoryId) {
  const result = await apiGet(
    `/categories/${encodeURIComponent(categoryId)}/variables`,
    {
      max: 200
    }
  );

  return isValidArray(result.data)
    ? result.data
    : [];
}

// 并发任务控制
async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);

  let currentIndex = 0;

  async function runWorker() {
    while (true) {
      const index = currentIndex++;

      if (index >= items.length) {
        return;
      }

      results[index] = await worker(
        items[index],
        index
      );
    }
  }

  const workerCount = Math.min(
    concurrency,
    items.length
  );

  await Promise.all(
    Array.from(
      { length: workerCount },
      () => runWorker()
    )
  );

  return results;
}

// ============================================================
// 9. 时间处理
// ============================================================

// 将 ISO 8601 时间转换为秒数
function parseDuration(value) {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  const text = String(value);

  // 处理 PT1H2M3.5S 格式
  const match = text.match(
    /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i
  );

  if (!match) {
    return null;
  }

  const hours = Number(match[1] || 0);

  const minutes = Number(match[2] || 0);

  const seconds = Number(match[3] || 0);

  return hours * 3600 + minutes * 60 + seconds;
}

// 获取原始时间秒数
function getTimeSeconds(times, type) {
  if (!times) {
    return null;
  }

  const rawSeconds = times[`${type}_t`];

  if (
    rawSeconds !== null &&
    rawSeconds !== undefined &&
    Number.isFinite(Number(rawSeconds))
  ) {
    return Number(rawSeconds);
  }

  return parseDuration(times[type]);
}

// 格式化时间
function formatTime(seconds) {
  if (
    seconds === null ||
    seconds === undefined ||
    !Number.isFinite(Number(seconds))
  ) {
    return '—';
  }

  let remaining = Number(seconds);

  const hours = Math.floor(remaining / 3600);

  remaining -= hours * 3600;

  const minutes = Math.floor(remaining / 60);

  remaining -= minutes * 60;

  const secs = remaining.toFixed(2);

  if (hours > 0) {
    return (
      `${hours}h ` +
      `${String(minutes).padStart(2, '0')}m ` +
      `${String(secs).padStart(5, '0')}s`
    );
  }

  if (minutes > 0) {
    return (
      `${minutes}m ` +
      `${String(secs).padStart(5, '0')}s`
    );
  }

  return `${secs}s`;
}

// ============================================================
// 10. 变量值解析
// ============================================================

function getVariableValue(run, variable) {
  const values = run.values || {};

  const rawValue = values[variable.id];

  if (
    rawValue === null ||
    rawValue === undefined
  ) {
    return null;
  }

  // 兼容字符串和对象形式
  const valueId =
    typeof rawValue === 'object'
      ? rawValue.value
      : rawValue;

  if (
    valueId === null ||
    valueId === undefined
  ) {
    return null;
  }

  const valueText = String(valueId);

  // 预定义变量
  const predefinedValues =
    variable.values?.values || {};

  const predefined = predefinedValues[valueText];

  if (predefined !== undefined) {
    if (typeof predefined === 'string') {
      return predefined;
    }

    return (
      predefined.label ||
      predefined.name ||
      valueText
    );
  }

  // 用户自定义变量
  return valueText;
}

// 获取 Patch
function getPatch(run, variables) {
  const patchVariable = variables.find(variable => {
    const name = String(variable.name || '').trim().toLowerCase();

    return (
      name === 'patch' ||
      name === 'version' ||
      name.includes('game version')
    );
  });

  if (!patchVariable) {
    return null;
  }

  return getVariableValue(run, patchVariable);
}

// 获取 Subcategory
function getSubcategory(run, variables) {
  const result = [];

  for (const variable of variables) {
    if (variable['is-subcategory'] !== true) {
      continue;
    }

    const value = getVariableValue(run, variable);

    if (value === null) {
      continue;
    }

    result.push({
      id: variable.id,

      name: variable.name,

      value
    });
  }

  return result;
}

// 获取全部变量的可读值
function getAllVariableValues(run, variables) {
  const result = {};

  for (const variable of variables) {
    const value = getVariableValue(run, variable);

    if (value === null) {
      continue;
    }

    result[variable.id] = {
      name: variable.name,

      value
    };
  }

  return result;
}

// ============================================================
// 11. 视频链接处理
// ============================================================

function getVideoLinks(videos) {
  if (!videos) {
    return [];
  }

  const links = isValidArray(videos.links)
    ? videos.links
    : [];

  return links
    .map(item => {
      const uri = item?.uri;

      if (
        typeof uri !== 'string' ||
        !/^https?:\/\//i.test(uri)
      ) {
        return null;
      }

      return {
        uri
      };
    })
    .filter(Boolean);
}

// ============================================================
// 12. 整理单条成绩
// ============================================================

function normalizeRun(item, category, variables) {
  const run = item.run || {};

  const times = run.times || {};

  const lrtSeconds = getTimeSeconds(
    times,
    'realtime_noloads'
  );

  const rtaSeconds = getTimeSeconds(
    times,
    'realtime'
  );

  const videos = getVideoLinks(run.videos);

  const subcategory = getSubcategory(
    run,
    variables
  );

  const patch = getPatch(
    run,
    variables
  );

  return {
    // ========================================================
    // Speedrun.com 原始字段
    // ========================================================

    id: run.id || null,

    weblink: run.weblink || '',

    game: run.game || null,

    level: run.level || null,

    category: run.category || category.id,

    videos: run.videos || null,

    comment: run.comment || null,

    status: run.status || null,

    players: run.players || [],

    date: run.date || null,

    'date-time': run['date-time'] || null,

    submitted: run.submitted || null,

    times: run.times || {},

    system: run.system || null,

    splits: run.splits || null,

    values: run.values || {},

    // ========================================================
    // 排名数据
    // ========================================================

    place: item.place ?? null,

    // ========================================================
    // 展示字段
    // ========================================================

    Category: category.name || 'Unknown',

    CategoryID: category.id,

    CategoryType: category.type || null,

    CategoryWeblink: category.weblink || '',

    LRT: formatTime(lrtSeconds),

    LRTSeconds: lrtSeconds,

    RTA: formatTime(rtaSeconds),

    RTASeconds: rtaSeconds,

    Date: run.date || null,

    Rank: item.place ?? null,

    Patch: patch,

    Subcategory: subcategory,

    VariableValues: getAllVariableValues(
      run,
      variables
    ),

    Video: videos,

    VideoURL: videos[0]?.uri || null
  };
}

// ============================================================
// 13. 获取单个游戏的全部成绩
// ============================================================


async function getGameRuns(gameConfig, userId) {
  const game = await findGame(gameConfig.searchName);

  const personalBests = await getPersonalBests(
    userId,
    game.id
  );

  console.log(
    `[Speedrun] ${gameConfig.name}：取得个人最佳 ${personalBests.length} 条`
  );

  // ========================================================
  // 解析分类 ID
  // ========================================================

  const categoryIds = [
    ...new Set(
      personalBests
        .map(item => {
          const category = item.category;
          const run = item.run || {};

          if (
            category &&
            typeof category === 'object' &&
            category.id
          ) {
            return category.id;
          }

          if (typeof category === 'string') {
            return category;
          }

          return run.category || null;
        })
        .filter(Boolean)
    )
  ];

  console.log(
    `[Speedrun] ${gameConfig.name}：发现 ${categoryIds.length} 个分类`
  );

  // ========================================================
  // 获取完整分类信息
  // ========================================================

  const categoryResults = await runWithConcurrency(
    categoryIds,
    VARIABLE_CONCURRENCY,
    async categoryId => {
      try {
        const result = await apiGet(
          `/categories/${encodeURIComponent(categoryId)}`
        );

        const category = result.data;

        if (
          !category ||
          !category.id ||
          !category.type
        ) {
          throw new Error('分类详情缺少 id 或 type');
        }

        return category;

      } catch (error) {
        console.error(
          `[Speedrun] 分类详情获取失败：${categoryId}，${error.message}`
        );

        return null;
      }
    }
  );

  const categoryMap = new Map();

  for (const category of categoryResults) {
    if (category) {
      categoryMap.set(
        category.id,
        category
      );
    }
  }

  // ========================================================
  // 将分类详情重新关联到成绩
  // ========================================================

  const fullGameRuns = [];

  for (const item of personalBests) {
    const originalCategory = item.category;
    const run = item.run || {};

    const categoryId =
      (
        originalCategory &&
        typeof originalCategory === 'object'
          ? originalCategory.id
          : null
      ) ||
      (
        typeof originalCategory === 'string'
          ? originalCategory
          : null
      ) ||
      run.category;

    const category = categoryMap.get(categoryId);

    if (!category) {
      console.warn(
        `[Speedrun] 无法解析成绩分类：${categoryId || 'unknown'}`
      );

      continue;
    }

    if (category.type !== 'per-game') {
      continue;
    }

    fullGameRuns.push({
      ...item,
      category
    });
  }

  console.log(
    `[Speedrun] ${gameConfig.name}：Full Game 成绩 ${fullGameRuns.length} 条`
  );

  // ========================================================
  // 按分类整理成绩
  // ========================================================

  const categoryMapForRuns = new Map();

  for (const item of fullGameRuns) {
    const category = item.category;

    if (!categoryMapForRuns.has(category.id)) {
      categoryMapForRuns.set(category.id, {
        category,
        items: []
      });
    }

    categoryMapForRuns.get(category.id).items.push(item);
  }

  const categoryEntries = Array.from(
    categoryMapForRuns.values()
  );

  // ========================================================
  // 获取分类变量
  // ========================================================

  const variableResults = await runWithConcurrency(
    categoryEntries,
    VARIABLE_CONCURRENCY,
    async entry => {
      try {
        return await getCategoryVariables(
          entry.category.id
        );

      } catch (error) {
        console.error(
          `[Speedrun] 分类变量获取失败：${entry.category.name}（${entry.category.id}），${error.message}`
        );

        return [];
      }
    }
  );

  // ========================================================
  // 整理最终成绩
  // ========================================================

  const categories = [];

  for (
    let index = 0;
    index < categoryEntries.length;
    index++
  ) {
    const entry = categoryEntries[index];

    const variables = variableResults[index];

    const runs = entry.items.map(item => {
      return normalizeRun(
        item,
        entry.category,
        variables
      );
    });

    runs.sort((a, b) => {
      if (a.Rank === null) return 1;

      if (b.Rank === null) return -1;

      return a.Rank - b.Rank;
    });

    categories.push({
      id: entry.category.id,

      name: entry.category.name,

      type: entry.category.type,

      weblink: entry.category.weblink || '',

      variables,

      runs
    });
  }

  const totalRuns = categories.reduce(
    (total, category) => {
      return total + category.runs.length;
    },
    0
  );

  console.log(
    `[Speedrun] ${gameConfig.name}：最终整理 ${categories.length} 个分类，${totalRuns} 条成绩`
  );

  return {
    id: game.id,

    name: getDisplayName(game) || gameConfig.name,

    abbreviation: game.abbreviation || null,

    weblink: game.weblink || '',

    assets: game.assets || null,

    categories
  };
}


// ============================================================
// 14. 获取全部游戏成绩
// ============================================================


async function fetchAllRuns() {
  console.log('[Speedrun] 开始获取 Speedrun.com 数据');

  const user = await findUser();

  const games = [];

  for (const gameConfig of SPEEDRUN_GAMES) {
    console.log(
      `[Speedrun] 正在获取：${gameConfig.name}`
    );

    try {
      const game = await getGameRuns(
        gameConfig,
        user.id
      );

      const runCount = game.categories.reduce(
        (total, category) => {
          return total + category.runs.length;
        },
        0
      );

      games.push(game);

      console.log(
        `[Speedrun] ${gameConfig.name} 获取完成：` +
        `${game.categories.length} 个分类，${runCount} 条成绩`
      );

    } catch (error) {
      console.error(
        `[Speedrun] ${gameConfig.name} 获取失败：${error.message}`
      );

      // 一个游戏失败，不影响其他游戏
      games.push({
        id: null,

        name: gameConfig.name,

        abbreviation: null,

        weblink: '',

        assets: null,

        categories: [],

        error: error.message
      });
    }
  }

  // 统计所有游戏的有效成绩
  const totalRuns = games.reduce(
    (total, game) => {
      return total + (game.categories || []).reduce(
        (gameTotal, category) => {
          return gameTotal + (
            Array.isArray(category.runs)
              ? category.runs.length
              : 0
          );
        },
        0
      );
    },
    0
  );

  // 不允许把空成绩结果写入缓存
  if (totalRuns === 0) {
    const errors = games
      .filter(game => game.error)
      .map(game => `${game.name}: ${game.error}`);

    throw new Error(
      errors.length > 0
        ? `没有获取到任何成绩。${errors.join('；')}`
        : 'API 请求成功，但没有获取到任何 Full Game 成绩'
    );
  }

  const now = new Date().toISOString();

  console.log(
    `[Speedrun] 全部游戏处理完成，共获取 ${totalRuns} 条成绩`
  );

  return {
    schemaVersion: 1,

    player: {
      id: user.id,

      name: getDisplayName(user),

      weblink: user.weblink || '',

      signup: user.signup || null,

      location: user.location || null,

      twitch: user.twitch || null,

      youtube: user.youtube || null
    },

    games,

    updatedAt: now,

    cacheUpdatedAt: now
  };
}

// ============================================================
// 15. 缓存刷新
// ============================================================

async function getSpeedrunData(forceRefresh = false) {
  const now = Date.now();

  // 只有真正包含成绩的缓存，才允许直接使用
  if (
    !forceRefresh &&
    hasAnyRuns(cacheData) &&
    cacheTime > 0 &&
    now - cacheTime < CACHE_TTL
  ) {
    console.log(
      '[Speedrun] 使用有效缓存，跳过 API 请求'
    );

    return cacheData;
  }

  console.log(
    '[Speedrun] 缓存无效或已过期，开始重新获取数据'
  );

  // 防止并发刷新
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const newData = await fetchAllRuns();

      // 再次确认数据中确实有成绩
      if (!hasAnyRuns(newData)) {
        throw new Error(
          '获取结果没有包含任何有效成绩，拒绝更新缓存'
        );
      }

      // 成功后才覆盖旧缓存
      saveCacheToDisk(newData);

      cacheData = newData;

      cacheTime = Date.now();

      console.log(
        '[Speedrun] 缓存更新成功'
      );

      return cacheData;

    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ============================================================
// 16. 查找缓存中的成绩
// ============================================================

function findCachedRun(runId) {
  if (!cacheData || !Array.isArray(cacheData.games)) {
    return null;
  }

  for (const game of cacheData.games) {
    for (const category of game.categories || []) {
      const run = (category.runs || []).find(item => {
        return item.id === runId;
      });

      if (run) {
        return {
          game,
          category,
          run
        };
      }
    }
  }

  return null;
}

// ============================================================
// 17. 视频播放信息
// ============================================================

// 生成视频播放信息
function createVideoInfo(uri, requestHost) {
  let url;

  try {
    url = new URL(uri);
  } catch (_) {
    return {
      url: uri,
      type: 'external',
      embedUrl: null
    };
  }

  const hostname = url.hostname.toLowerCase();

  // YouTube
  if (
    hostname === 'youtu.be' ||
    hostname.endsWith('youtube.com') ||
    hostname.endsWith('youtube-nocookie.com')
  ) {
    let videoId = null;

    if (hostname === 'youtu.be') {
      videoId = url.pathname.split('/').filter(Boolean)[0];

    } else if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v');

    } else {
      const parts = url.pathname.split('/').filter(Boolean);

      if (
        ['embed', 'shorts', 'live'].includes(parts[0])
      ) {
        videoId = parts[1] || null;
      }
    }

    if (videoId) {
      return {
        url: uri,

        type: 'youtube',

        embedUrl:
          `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`
      };
    }
  }

  // Twitch
  if (
    hostname === 'twitch.tv' ||
    hostname.endsWith('.twitch.tv')
  ) {
    const parts = url.pathname.split('/').filter(Boolean);

    const parent = String(requestHost || '')
      .split(':')[0];

    if (
      parent &&
      /^[a-zA-Z0-9.-]+$/.test(parent)
    ) {
      if (parts[0] === 'videos' && parts[1]) {
        return {
          url: uri,

          type: 'twitch',

          embedUrl:
            `https://player.twitch.tv/?video=v${encodeURIComponent(parts[1])}` +
            `&parent=${encodeURIComponent(parent)}`
        };
      }

      if (parts[0] === 'clip' && parts[1]) {
        return {
          url: uri,

          type: 'twitch',

          embedUrl:
            `https://clips.twitch.tv/embed?clip=${encodeURIComponent(parts[1])}` +
            `&parent=${encodeURIComponent(parent)}`
        };
      }

      if (parts[0] === 'clips' && parts[1] && parts[2]) {
        return {
          url: uri,

          type: 'twitch',

          embedUrl:
            `https://clips.twitch.tv/embed?clip=${encodeURIComponent(parts[2])}` +
            `&parent=${encodeURIComponent(parent)}`
        };
      }
    }

    return {
      url: uri,

      type: 'twitch',

      embedUrl: null
    };
  }

  // Vimeo
  if (
    hostname === 'vimeo.com' ||
    hostname.endsWith('.vimeo.com')
  ) {
    const parts = url.pathname.split('/').filter(Boolean);

    const videoId = parts.find(part => /^\d+$/.test(part));

    if (videoId) {
      return {
        url: uri,

        type: 'vimeo',

        embedUrl:
          `https://player.vimeo.com/video/${videoId}`
      };
    }
  }

  // 直接媒体文件
  if (/\.(mp4|webm|ogg|m3u8)(?:$|\?)/i.test(uri)) {
    return {
      url: uri,

      type: 'direct',

      embedUrl: uri
    };
  }

  return {
    url: uri,

    type: 'external',

    embedUrl: null
  };
}

// ============================================================
// 18. Express Router
// ============================================================

function createSpeedrunRouter() {
  const router = express.Router();

  // ----------------------------------------------------------
  // 页面路由
  // ----------------------------------------------------------

  function sendPage(fileName, res) {
    const filePath = path.join(
      STATIC_DIR,
      fileName
    );

    res.sendFile(filePath, error => {
      if (error && !res.headersSent) {
        console.error(
          `[Speedrun] 页面加载失败 ${fileName}：${error.message}`
        );

        res.status(error.statusCode || 500).send(
          '页面加载失败'
        );
      }
    });
  }

  // 分支主页
  router.get('/', (req, res) => {
    sendPage('index.html', res);
  });

  // 成绩列表
  router.get('/runlist', (req, res) => {
    sendPage('runlist.html', res);
  });

  // 视频播放
  router.get('/runvideo', (req, res) => {
    sendPage('runvideo.html', res);
  });

  // ----------------------------------------------------------
  // 获取成绩数据
  // GET /api/speedrun/runs
  // ----------------------------------------------------------

  async function handleGetRuns(req, res) {
    try {
      let forceRefresh = req.query.refresh === '1';

      // 手动刷新限流，避免公开接口被反复触发
      if (forceRefresh) {
        const now = Date.now();

        if (
          now - lastManualRefreshTime <
          MANUAL_REFRESH_INTERVAL
        ) {
          forceRefresh = false;

        } else {
          lastManualRefreshTime = now;
        }
      }

      const data = await getSpeedrunData(forceRefresh);

      return res.json({
        success: true,

        stale: false,

        notice: null,

        ...data
      });

    } catch (error) {
      console.error(
        `[Speedrun] 获取成绩失败：${error.message}`
      );

      // 只有真正存在成绩的旧缓存，才允许作为备用数据
      if (hasAnyRuns(cacheData)) {
        return res.json({
          success: true,

          stale: true,

          notice: STALE_MESSAGE,

          error: error.message,

          ...cacheData
        });
      }

      // 没有历史成绩时，明确返回获取失败
      return res.status(502).json({
        success: false,

        stale: false,

        notice: 'Speedrun.com 数据获取失败，当前没有可用的历史缓存',

        error: error.message,

        games: []
      });
    }
  }

  router.get(
    '/api/speedrun/runs',
    handleGetRuns
  );

  // 兼容简短接口
  router.get(
    '/api/runs',
    handleGetRuns
  );

  // ----------------------------------------------------------
  // 获取单条成绩的视频信息
  // GET /api/speedrun/run/:runId/video
  // ----------------------------------------------------------

  function handleGetVideo(req, res) {
    const runId = String(req.params.runId || '');

    if (!/^[a-zA-Z0-9_-]+$/.test(runId)) {
      return res.status(400).json({
        success: false,

        error: 'Run ID 格式不正确'
      });
    }

    const result = findCachedRun(runId);

    if (!result) {
      return res.status(404).json({
        success: false,

        error: '没有找到该成绩，请先加载成绩列表'
      });
    }

    const { game, category, run } = result;

    const rawVideos = run.videos || {};

    const videos = getVideoLinks(rawVideos).map(item => {
      return {
        ...item,

        ...createVideoInfo(
          item.uri,
          req.get('host')
        )
      };
    });

    return res.json({
      success: true,

      stale: Boolean(
        cacheTime === 0 ||
        Date.now() - cacheTime >= CACHE_TTL
      ),

      notice:
        cacheTime === 0 ||
        Date.now() - cacheTime >= CACHE_TTL
          ? STALE_MESSAGE
          : null,

      game: {
        id: game.id,
        name: game.name
      },

      category: {
        id: category.id,
        name: category.name
      },

      run: {
        id: run.id,

        weblink: run.weblink,

        date: run.Date,

        LRT: run.LRT,

        RTA: run.RTA,

        Rank: run.Rank,

        Patch: run.Patch,

        Subcategory: run.Subcategory,

        comment: run.comment,

        status: run.status,

        videos: rawVideos,

        videoList: videos
      }
    });
  }

  router.get(
    '/api/speedrun/run/:runId/video',
    handleGetVideo
  );

  // 兼容简短接口
  router.get(
    '/api/speedrun/video/:runId',
    handleGetVideo
  );

  // ----------------------------------------------------------
  // 获取单条成绩完整信息
  // GET /api/speedrun/run/:runId
  // ----------------------------------------------------------

  router.get(
    '/api/speedrun/run/:runId',
    (req, res) => {
      const runId = String(req.params.runId || '');

      if (!/^[a-zA-Z0-9_-]+$/.test(runId)) {
        return res.status(400).json({
          success: false,

          error: 'Run ID 格式不正确'
        });
      }

      const result = findCachedRun(runId);

      if (!result) {
        return res.status(404).json({
          success: false,

          error: '没有找到该成绩'
        });
      }

      return res.json({
        success: true,

        ...result
      });
    }
  );

  return router;
}

// ============================================================
// 19. 导出
// ============================================================

module.exports = {
  createSpeedrunRouter,

  getSpeedrunData
};
