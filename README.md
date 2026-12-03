
# 猴几切片组 · Yihou Speedrun

<p align="center">
  <img src="src/speedrun/logo.png" alt="猴几切片组" width="180">
</p>

<p align="center">
  <strong>记录速通，分享精彩。</strong>
</p>

本分支基于 [XIGEMBiliREC](https://github.com/MINEFLFQ/XIGEMBiliREC) 的 `main` 分支开发，面向 **翼侯大人（Yihou）** 的 Speedrun 成绩展示与直播切片内容整理。

在保留原有 Bilibili 直播录制、视频预览和切片管理功能的基础上，本分支增加了 Speedrun.com 数据获取、世界纪录展示及独立主页，并将原有切片平台整合至 `/liveclip/` 路径下。

**本分支的通用项目说明、安装与部署方式，请参考 [main 分支 README](https://github.com/MINEFLFQ/XIGEMBiliREC/blob/main/README.md)。**

---

## 1. 分支特色

### Speedrun.com 成绩展示

以 Speedrun.com 用户 **[Yihou](https://www.speedrun.com/users/Yihou)** 为数据来源，自动获取并展示个人最佳成绩。

当前关注的游戏：

- [Hollow Knight](https://www.speedrun.com/hollow_knight)
- [Hollow Knight: Silksong](https://www.speedrun.com/hollow_knight_silksong)

目前仅收集 Full Game（`per-game`）分类下的成绩，不包含单关卡成绩。

成绩数据包含：

- 游戏及分类信息
- 成绩排名
- LRT（Real Time without Loads）
- RTA（Real Time）
- 提交日期
- 游戏版本（Patch）
- Subcategory 子分类
- 分类变量信息
- Speedrun.com 原始成绩链接
- 成绩关联的视频链接

主页会自动筛选排名第一的成绩，集中展示当前世界纪录，并提供视频链接。

### 数据缓存

Speedrun.com 数据由后端模块统一获取和整理：

- 缓存有效期：30 分钟
- 手动刷新最短间隔：60 秒
- API 请求超时：15 秒
- 支持分页获取个人最佳成绩
- 分类变量采用并发获取
- 网络请求失败时，优先保留并返回已有历史缓存

相关数据保存在 `config/speedrun/runlist.json`，由程序自动维护。

### 独立主页

Speedrun 模式拥有独立的主页，主要展示：

1. **Yihou 介绍**：玩家简介及 Speedrun.com、Bilibili 个人主页入口。
2. **现有世界纪录**：自动获取并展示当前排名第一的成绩。
3. **关于切片组**：介绍猴几切片组及其成立目的。
4. **后续扩展区域**：为后续内容预留空间。

页面使用项目共享的 `src/style.css`，并支持原有的浅色 / 深色主题切换。

---

## 2. 路由差异

启用 Speedrun 模式后，网站根路径由本分支接管，原有 XIGEMBiliREC 功能统一迁移到 `/liveclip/`。

| 路径 | 功能 |
|---|---|
| `/` | Speedrun 独立主页 |
| `/runlist` | 成绩列表页面路由 |
| `/runvideo` | 成绩视频页面路由 |
| `/liveclip/` | 原 XIGEMBiliREC 切片平台 |
| `/src/` | 前端公共资源 |
| `/static/` | Speedrun 页面及静态资源 |

### 访问权限

- Speedrun 主页及其公开页面不需要登录。
- `/src/` 和 `/static/` 下的静态资源不需要登录。
- 原切片平台仍然使用 XIGEMBiliREC 原有的用户登录和管理员权限体系。
- Speedrun 模式不会取消原切片平台的登录保护。

**进入原切片平台：**

`http://服务器地址:端口/liveclip/`

---

## 3. Speedrun API

本分支新增的后端模块为 `modules/speedrun.js`。

| 请求方式 | API | 说明 |
|---|---|---|
| GET | `/api/speedrun/runs` | 获取 Speedrun 成绩数据 |
| GET | `/api/runs` | 成绩数据兼容接口 |
| GET | `/api/speedrun/run/:runId` | 获取单条成绩完整信息 |
| GET | `/api/speedrun/run/:runId/video` | 获取单条成绩的视频信息 |
| GET | `/api/speedrun/video/:runId` | 视频信息兼容接口 |

成绩数据由 Speedrun.com API v1 提供。

视频信息支持识别 YouTube、Twitch、Vimeo 和直接媒体文件链接，并根据来源生成相应的播放信息。

---

## 4. 猴几切片组

猴几切片组成立于 **2026 年 12 月 3 日**，专注于翼侯大人速通直播内容的切片、记录与传播。

我们希望通过整理直播中的精彩瞬间，让更多玩家能够了解速通、关注速通，也让每一次值得纪念的成绩与高光时刻得到更好的记录。

无论是紧张刺激的世界纪录挑战，还是直播过程中的趣味片段，都是我们希望留存和分享的内容。

**相关主页：**

- [翼侯大人 · Bilibili](https://space.bilibili.com/2978046)
- [翼侯大人 · Speedrun.com](https://www.speedrun.com/users/Yihou)

---

## 5. 项目结构

本分支新增或重点使用的文件：

```text
config/
└── speedrun/
    ├── run.json
    └── runlist.json

modules/
└── speedrun.js

src/
├── style.css
└── speedrun/
    ├── theme.js
    ├── index.js
    ├── scroll-snap.css
    ├── hk.ico
    ├── hks.ico
    ├── im0.png
    └── im1.png

static/
├── index.html
├── runlist.html
└── runvideo.html
```

其中：

- `modules/speedrun.js`：Speedrun 数据获取、缓存及路由。
- `src/speedrun/`：Speedrun 页面专用脚本、样式和图片资源。
- `static/`：Speedrun 模式使用的公开页面。
- `config/speedrun/run.json`：Speedrun 模式开关。
- `config/speedrun/runlist.json`：成绩数据缓存。

---

<p align="center">
  <strong>Keep improving. Keep recording.</strong>
</p>
