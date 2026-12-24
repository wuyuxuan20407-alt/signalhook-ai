<div align="center">

<img src="docs/images/fig-hero.png" alt="SignalHook AI · 猎钩 AI：一线 B2B 销售的 AI 作战副驾驶与自动档案员" width="100%">

<br>

[![License: MIT](https://img.shields.io/badge/License-MIT-1D4ED8.svg?style=flat-square)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-0F172A.svg?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5-1E3A8A.svg?style=flat-square)
![Vercel AI SDK](https://img.shields.io/badge/Vercel%20AI%20SDK-7-2563EB.svg?style=flat-square)
![零 Key 可演示](https://img.shields.io/badge/Demo-零%20Key%20离线可跑-3B82F6.svg?style=flat-square)
![数据只存本机](https://img.shields.io/badge/数据-只存本机浏览器-475569.svg?style=flat-square)

**[真实界面](#真实界面)** · **[三个场景](#三个场景a--b--c-全链路闭环)** · **[Agent 架构](#agent-架构与防幻觉自检)** · **[评测证据](#评测证据30-题黄金集-v1--v2)** · **[AI 能力在哪](#ai-能力在哪)** · **[快速开始](#快速开始)** · **[产品文档](#产品文档)**

</div>

<br>

## 这是什么

**SignalHook AI（猎钩 AI）** 是给一线 B2B 销售用的 AI 作战副驾驶与自动档案员：销售在同一个对话框里输入一句话、一张微信截图或一段口述，Agent 自动判断这是「拜访前摸底」「异议救场」还是「拜访后复盘」，检索自家产品知识库后给出能直接用的作战卡或话术。拜访后的口述复盘会被自动抽取成结构化字段，写回对应客户的档案，成为下次跟进时的前情记忆。

<br>

## 真实界面

<img src="docs/images/fig-ui-workspace.png" alt="SignalHook AI 三栏工作台真实截图：左栏客户与知识库导航，中栏多模态对话，右栏客户结构化档案" width="100%">

| 区域 | 作用 |
|---|---|
| 左栏 · 客户与知识库 | 切换我方公司知识库、上传产品资料，按客户查看 S/A/B/D 评级和跟进阶段 |
| 中栏 · 多模态对话 | 支持文字、粘贴微信截图、按住说话；每条回复标注意图，并给出可一键复制的微信话术 |
| 右栏 · 客户档案 | 企业画像、决策与需求、竞品与预算、下一步跟进；可切换「全局客户总表」并导出 CSV |

<br>

## 三个场景：A → B → C 全链路闭环

<img src="docs/images/fig-workflow.png" alt="A 战前背调、B 异议沉默救场、C 战后语音复盘的销售全链路闭环图" width="100%">

| 场景 | 销售遇到的问题 | 输入 | Agent 做了什么 | 交付 |
|---|---|---|---|---|
| **A · 战前背调** | 只有一个公司名，不知道对方情况和怎么开场 | 公司名、官网链接、企业线索 | 读取官网或搜索企业信息，结合自家知识库评估匹配度并评级 | 一页纸作战卡：S/A/B/D 评级、开场白、三个关键提问 |
| **B · 异议 / 沉默救场** | 客户嫌贵、说在用竞品、或说完「发资料看看」就不再回复 | 微信聊天截图或客户原话 | 视觉模型识图转录，带入该客户前情记忆，检索同行案例；没有同业案例时改用 ROI 算账 | 异议诊断与应对策略，加两条可直接发送的微信话术 |
| **C · 战后语音复盘** | 拜访完不想填 CRM，客户细节很快忘掉 | 口述拜访经过（语音或文字） | 语音转写后只从本轮原话抽取字段，核对客户与编辑冲突后写入 | 自动回填档案并高亮新字段，提示缺项，生成跟进消息草稿 |

只有场景 C 能通过对话自动更新客户档案。C 沉淀下来的字段，会在下次 B 救场时作为该客户的前情记忆带入。

<br>

## Agent 架构与防幻觉自检

<img src="docs/images/fig-arch.png" alt="SignalHook AI Agent 架构：多模态输入、意图路由、三个 Skill 与双记忆底座、Claims 防幻觉质检、结构化输出" width="100%">

- **意图路由**：文字由主力模型 `deepseek-v4.1-flash-1214` 判断意图，截图由 `gpt-4o-mini` 在识图的同时判断意图，再由 `resolveRoute` 合并模型判断与本地规则。没有配置 Key 时走本地规则。
- **三个 Skill**：`PRE_VISIT_RESEARCH`（摸底）、`OBJECTION_AND_REVIVAL`（异议破局）、`POST_VISIT_DEBRIEF`（复盘归档），另有通用资料问答 `GENERAL`。
- **双记忆底座**：企业知识库 RAG 优先用 `text-embedding-3-small` 向量检索，不可用时回退 BM25；客户长期记忆保存在浏览器 LocalStorage，按公司隔离。
- **防幻觉自检**：输出前检查无依据的参数、价格和承诺，拦截把演示案例说成真实成交背书的表述，并检查套话；不通过时重写一次。复盘抽取的字段必须能在原话中找到依据。
- **职责边界**：检索、网页读取和写档都由程序调用，模型不能自行调用工具或修改工作区。

<br>

## 评测证据：30 题黄金集 v1 → v2

<img src="docs/images/fig-eval.png" alt="30 题黄金评测集 v1 与 v2 对比看板，含复盘字段抽取回归的诚实记录" width="100%">

同一套 30 题（A 摸底、B 异议、C 复盘各 10 题），每题独立跑 3 次，共 90 次。

| 指标 | v1 基线 | v2 优化版 |
|---|---:|---:|
| 意图路由准确率 | 93.3% (84/90) | **100.0% (90/90)** |
| 有效返回率 | 63.3% (57/90) | **98.9% (89/90)** |
| A 拜访摸底交付 | 83.3% (25/30) | 96.7% (29/30) |
| B 异议救场交付 | 6.7% (2/30) | **100.0% (30/30)** |
| C 复盘归档交付 | 100.0% (30/30) | 100.0% (30/30) |
| 截图解析率 | 58.3% (7/12) | **100.0% (12/12)** |
| 事实核验通过（全量口径） | 35.0% (21/60) | **96.7% (58/60)** |
| 话术质量（满分 5） | 4.19 | **4.46** |
| P95 端到端耗时 | 64.9 s | 34.1 s |
| 复盘字段抽取（八格 F1） | 98.8% | 95.2% ⚠ |

> **诚实记录回归**：复盘字段抽取八格 F1 从 98.8% 降到 95.2%，共漏抽 15 项，没有发现空字段误填。这一项已列入后续优化，评测没有挑选轮次，也没有补跑替换。

说明：v2 同时调整了看图模型、异议话术规则、时限和 RAG 筛查，上表比较的是完整流程，不能把变化全部归因于模型。话术与事实筛查是自动规则给出的暂定参考值，两位评审的独立校准尚未完成。完整过程见 [03-模型与Agent评测报告.md](03-模型与Agent评测报告.md)。

<br>

## AI 能力在哪

| AI 能力 | 用到的模型 | 在产品里的位置 |
|---|---|---|
| 意图识别与路由 | `deepseek-v4.1-flash-1214` | 每次发送后，先判断属于摸底、异议、复盘还是通用问答 |
| 微信截图理解 | `gpt-4o-mini` | 粘贴截图时，转录聊天内容并判断意图 |
| 语音转文字 | `whisper-1` | 按住说话，松开后转写进口述草稿 |
| 作战卡、话术与字段抽取 | `deepseek-v4.1-flash-1214` | 三个 Skill 分别生成作战卡、异议话术和复盘字段 |
| 知识库语义检索 | `text-embedding-3-small` | 从自家产品资料和案例中找最相关的片段 |

以上在线能力通过 AiHubMix 网关调用。不填 Key 时，应用改用本地规则和 BM25 检索，可以跑通演示流程，但回复不是大模型生成的。

<br>

## 快速开始

需要 Node.js 22.13+ 和 npm。

```bash
npm ci
cp -n .env.example .env.local
npm run dev -- --hostname 127.0.0.1 --port 3137
```

打开 [http://127.0.0.1:3137](http://127.0.0.1:3137)。首次运行会载入示例公司和客户。

**零 Key 演示**：不填任何 Key，选中一个客户，点「一键填入示例复盘」并发送，可以看到本地规则抽取出的字段和缺项提示。

**启用完整 AI 能力**：在 `.env.local` 填入 `AIHUBMIX_API_KEY` 后重启服务。

| 变量 | 默认或用途 |
|---|---|
| `AIHUBMIX_API_KEY` | AiHubMix 密钥，看图、语音、向量检索和在线生成都需要它 |
| `AIHUBMIX_BASE_URL` | 默认 `https://aihubmix.com/v1` |
| `MODEL_PRIMARY` | `deepseek-v4.1-flash-1214`，负责文本路由、生成和归档 |
| `MODEL_VISION_SCREENSHOT` | `gpt-4o-mini`，读取截图 |
| `MODEL_STT` | `whisper-1`，语音转文字 |
| `MODEL_EMBEDDING` | `text-embedding-3-small`，知识库向量检索 |
| `DEEPSEEK_API_KEY` | 可选，文本模型直连 DeepSeek 的备用方式 |
| `TAVILY_API_KEY` | 可选，按公司名搜索企业信息 |

请勿把密钥提交到仓库，也不要放进 `NEXT_PUBLIC_*` 变量。

### 复跑评测与工程检查

```bash
npm run eval -- --check   # 离线校验题集与资料，不调用模型
npm run eval              # 在线评测，需要 Key，会产生调用费用

npm run typecheck
npm test
npm run build
```

<br>

## 技术栈

| 层 | 选型 |
|---|---|
| 前端与服务端 | Next.js 16 App Router、React 19、TypeScript |
| 模型调用 | Vercel AI SDK、AiHubMix 统一网关 |
| 检索 | 向量检索（`text-embedding-3-small`）+ BM25 回退 |
| 本地存储 | LocalStorage（工作区、客户、会话）、IndexedDB（向量缓存） |
| 界面 | Tailwind CSS 4、Radix UI、react-resizable-panels |
| 评测 | 自建 30 题黄金集与评分脚本（`eval/`） |

<br>

## 产品文档

| 文档 | 内容 |
|---|---|
| [01-PRD与产品架构.md](01-PRD与产品架构.md) | 产品定位、目标用户、三大场景与产品架构 |
| [03-模型与Agent评测报告.md](03-模型与Agent评测报告.md) | 30 题黄金集 v1 与 v2 对比、逐项复核与评分口径 |
| [04-系统提示词设计文档.md](04-系统提示词设计文档.md) | 路由与三个场景的系统提示词设计 |
| [05-Agent技能设计与编排文档.md](05-Agent技能设计与编排文档.md) | 一次请求的执行流程、路由规则、记忆来源与写入边界 |

<br>

## 协议

本项目基于 [MIT License](LICENSE) 开源。
