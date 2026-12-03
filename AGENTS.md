# AGENTS.md

知页 Pagewise：本机优先的个人学习工作台。把 PPT 幻灯片与录音、书本照片与笔记、知识主题，整理成 AI 专家理解与分页的交互式讲解网页。

## 技术栈

- Node.js ≥ 22.9，ESM；Express 5 + multer；前端原生 HTML/CSS/JS，无框架、无构建步骤。
- AI：DeepSeek 视觉 / Responses API / ASR；配置 `OPENAI_API_KEY` 时可用图片模型生成知识主题插图。
- 测试：`node:test`（`tests/*.test.mjs`），AI 调用全部使用桩，不访问真实接口。

## 命令

- `npm install`：安装依赖。
- `npm start`：启动 http://127.0.0.1:4318（读取 `.env`，可用 `PORT` 覆盖）。
- `npm run check`：全部 JS 语法检查；新增 JS 文件必须加入该脚本。
- `npm test`：运行全部测试。提交前 `npm run check && npm test` 必须通过。

## 目录

- `server.mjs`：Express 路由装配与静态资源。
- `lib/`：`store.mjs` 本机 JSON 存储与修订号校验；`ai.mjs` DeepSeek 调用与提示词；`export.mjs` 隔离 HTML（`isolatedDocument` / `lectureDocument`）与导出分享；`lecture-pager.mjs` 讲解分页注入；`reading.mjs` 读书笔记；`knowledge.mjs` 知识会话与交互页；`knowledge-cover.mjs` 主题插图；`raw.mjs` DNG/TIFF 内嵌预览提取。
- `public/`：`app.js` PPT 工作台；`materials.js` / `generation.js` / `sidebar.js` / `reorder.js` / `share.js` / `audio.js` / `pick-transcript.js` 素材、生成与分享；`reading.js` / `reading-card.js` 读书笔记；`knowledge.js` / `knowledge-markup.js` 知识学习；`projects.js` / `project-gallery.js` / `project-switcher.js` 项目画廊与切换；`shared-title.js` 共享元素转场。
- `data/`：本机用户数据，已忽略；备份时整目录复制。
- `assets/reading-backgrounds/`：内置分享卡片背景。

## 关键约束

- 生成讲解一律在 sandbox iframe 中运行；预览、导出与分享经 `lectureDocument` 注入分页，不得放宽 CSP（`lectureContentPolicy`）。
- 讲解结构：`<main data-lesson-book>` + 2–4 个 `<section data-lesson-page="page-n">`，分页导航由宿主统一渲染。
- 写接口均带 `revision` 校验以防旧标签页覆盖新内容；错误以 `{error}` 返回。
- 前端使用原生 ES 模块与固定中文文案，不引入框架或打包器。
- 共享元素转场使用 View Transitions API，必须尊重 `prefers-reduced-motion`，并在结束后清理 `view-transition-name`。

## 密钥与提交

- 严禁提交 `.env`、`data/`、`*.log`、`.workbuddy/` 或任何密钥；`.gitignore` 已覆盖。
- 提交信息使用英文 Conventional Commits（现有历史为 feat / fix 前缀）。
