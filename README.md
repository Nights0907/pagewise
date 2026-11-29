# 知页 Pagewise

个人学习工作台：每页原始素材与思考 → AI 专家理解 → 交互式讲解。

## 启动
需要 Node.js 22.9 或更高版本。在本目录运行：

```powershell
npm install
Copy-Item .env.example .env
# 用编辑器填写 .env 的 DEEPSEEK_API_KEY，不要把密钥发到聊天或提交 Git
npm start
```

打开 http://127.0.0.1:4318。也可在 PowerShell 运行 `./start.ps1`。
更改 .env 后重启服务。默认知识模型 `deepseek-flash`，使用 DeepSeek 官方 Responses API 读取图片和生成讲解；转写使用 DeepSeek ASR。旧 OPENAI 配置不再使用。

## 使用
1. 批量导入 PNG/JPEG/WebP 截图（每张最多 10MB），或创建页面再上传。PPTX/PDF 请先在原软件导出为图片，首版不直接解析原文件。
2. 每页上传已截取的录音片段（最多24MB），点击转写，也可直接粘贴原文。DeepSeek转写限每段120秒；浏览器先解码为16kHz单声道16位PCM WAV，再发送转写，原始录音保持不变。无法解码的格式请改用WAV或MP3。添加思考、疑问和补充背景，保存修改。
3. 生成 AI 专家理解，检查概念、证据、关系、边界与疑问解答。可修改深入解释并保存。
4. 生成交互式讲解，核对图形与交互。导出 HTML 文件，可离线发送给其他人，无需 API Key。

材料保存到本机 data/。备份整个 data/ 即可；不要在服务运行时修改 JSON。当前只有单个学习库，无账号或公开托管。没有密钥也能导入、播放、编辑、保存材料。

左侧拖动每页旁的 ⠿ 手柄调整顺序，插入线表示放置位置，松手后自动保存。也可聚焦手柄后按 Alt + ↑ / ↓，拖动时按 Escape 取消。排序保留当前页面并先保存未保存的编辑，刷新或重启后顺序仍保留；新页追加到末尾。

保存为显式保存；切换页面、生成、上传和导出前会保存已编辑内容。关闭有未保存内容的页面会提示。若另一标签已修改同页，保存会拒绝覆盖：先复制当前编辑文本，再刷新获取最新版本。

原始材料变更后保留旧理解但标记过期；重新生成专家理解后，旧讲解也需重新生成才可导出。生成失败保留上一次结果。

## API 与导出
DeepSeek Key 仅在服务端读取。转写发送所选录音，专家提炼发送本页截图与文本，讲解生成发送专家理解。调用使用你的 DeepSeek API 额度。说明中的链接仅作素材文字，不自动抓取。

AI 生成 HTML 在独立 sandbox iframe 中运行，禁用同源权限、网络资源和表单提交；导出仍保留隔离。导出不会自动附带原始录音或笔记，但专家理解可能引用其中内容，分享前请核对。生成内容的事实与交互正确性仍需人工检查。

官方协议参考：[图片输入](https://api-docs.deepseek.com/guides/vision/)、[Responses API](https://api-docs.deepseek.com/guides/responses_api/)、[录音转写](https://api-docs.deepseek.com/guides/asr/)。

## 验证
`npm test` 运行存储、API 和生成隔离测试；`npm run check` 检查 JavaScript 语法。没有真实密钥时不能验证模型权限、费用或生成质量。
