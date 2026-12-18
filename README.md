# 🐙 GitTok

**像刷 TikTok 一样刷 GitHub。**

全屏竖向信息流，上下滑动逐个浏览 GitHub 仓库：项目主图自动铺满、README 免跳转展开、双击点赞爱心爆发、话题与作者站内闭环，登录后还能把 Star 真实同步到你的 GitHub 账号。纯前端、无后端、无追踪。

![技术栈](https://img.shields.io/badge/React_18-Vite_5-TypeScript-3178c6) ![依赖](https://img.shields.io/badge/依赖-仅4个运行时依赖-3fb950) ![后端](https://img.shields.io/badge/后端-无-8b949e)

![GitTok 全屏信息流](docs/screenshots/01-feed.png)

## ✨ 特性

- **🖥 全屏沉浸流** —— 一屏一仓库，逐卡吸附翻页（滚轮 / ↑↓ / J K / 触摸滑动）。快滑到底自动加载下一页，相邻卡的 README 与主图/视频提前预载，滑过去即秒出。
- **🎞 内容会动** —— 优先播放 README 里的 demo 视频（静音自动循环，右上角一键开声 🔊），其次项目主图铺满全屏，纯文字仓库回落到"一句话引言"排版。换图先预载、再交叉淡入，观看中画面不会被突然换掉。
- **🔗 站内闭环** —— 点卡片上的 `#话题` 直接切入该话题的频道流，点作者头像切入该作者的仓库流，像 TikTok 点 hashtag / 头像一样接着刷，不用跳出。
- **❤️ 双击点赞** —— 双击卡片任意空白处：SVG 爱心回弹爆发 + 四散小心 + 触觉震动，点赞/收藏保存在本地，刷新不丢。
- **📖 README 即看** —— 卡片上直接展开完整 README，面板内滚轮/空格正常滚动，滚到头才继续翻页，Esc 收起，全程不用跳 GitHub。
- **💬 讨论即评论** —— 不另建评论系统，讨论区直接复用仓库的 GitHub Issues：顶部把手、居中标题、最热/最新文本 Tab，看 issue 并内联展开正文与评论，底部固定 CTA 一键跳转原帖。
- **⭐ Star 同步** —— 登录 GitHub 后，右栏一键 Star / 取消 Star，真实同步到你的账号。
- **📌 接着刷** —— 浏览位置、频道选择、搜索词、时间窗全部存本地：刷新页面或改天再来，自动回到上次刷到的那张卡。
- **越刷越懂你** —— 本地记录最近看过的仓库，重复内容自动降权；「我的」里可以随时清除浏览记忆。
- **低可信提示** —— 新鲜流中体积极小、零 fork 的异常仓库会标记「谨慎打开」并排到页尾。
- **窄屏筛选** —— 热门/新鲜切到首屏顶部文本 Tab，时间窗收进右侧小按钮，移动端不再叠两层筛选。
- **🖥 桌面左栏** —— 宽屏（≥1280px）底栏切换为左侧竖向导航，信息流、我的、搜索与频道页同步右移，桌面浏览更接近 TikTok Web。
- **站内返回** —— 进入作者/话题频道或搜索结果后，左上角返回按钮与浏览器/安卓返回键都能逐级退回上一视图。
- **🧑‍💻 我的主页** —— 头像与收藏/点赞/已刷计数，收藏/点赞双 Tab + 三列仓库网格；点开仓库预览，清空与浏览记忆收进右上角更多菜单。
- **🔎 搜索页** —— 顶部固定搜索栏、最近搜索、热门方向列表；选中即进入同款滑动结果流。
- **🧭 频道页** —— 语言与主题分组列表、自定义主题输入，一屏选方向；进入后可从卡片随时更换频道。

## 🎬 界面速览

| 双击点赞 | 站内闭环 |
| --- | --- |
| <img src="docs/screenshots/02-like-burst.png" width="100%" alt="双击点赞爱心爆发"/> | <img src="docs/screenshots/04-channel.png" width="100%" alt="点作者头像切入作者频道流"/> |
| **双击空白处**：爱心爆发、右栏点亮、本地保存 | **点头像 / #话题**：直接刷作者的仓库流、话题频道流 |

| README 即看 | 我的主页 |
| --- | --- |
| <img src="docs/screenshots/03-readme.png" width="100%" alt="卡片上展开 README"/> | <img src="docs/screenshots/05-collection.png" width="100%" alt="我的主页 Profile 网格"/> |
| **免跳转**：Markdown 渲染、面板内正常滚动 | **Profile 网格**：收藏/点赞/已刷计数，点开预览 |

| 搜索 | 频道 |
| --- | --- |
| <img src="docs/screenshots/06-search.png" width="100%" alt="搜索页最近搜索与热门方向"/> | <img src="docs/screenshots/07-channel.png" width="100%" alt="频道页语言与主题分组"/> |
| **搜索页**：固定搜索栏、最近搜索、热门方向 | **频道页**：语言/主题分组，选一个方向开始 |

### 🖥 宽屏桌面

<img src="docs/screenshots/08-desktop.png" width="100%" alt="宽屏桌面左侧竖向导航"/>

> `≥1280px`：底部导航切换为左侧竖向导航，信息流内容右移，右侧操作栏保持贴边。

## 🎮 交互速查

| 操作 | 效果 |
| --- | --- |
| 滚轮 / ↑↓ / J K / PgUp PgDn / 触摸滑动 | 逐卡翻页 |
| 双击卡片空白处 / `L` | 点赞（爱心爆发） |
| `C` · `S` · `F` | 打开讨论 · Star 到 GitHub · 收藏 |
| `Esc` | 收起 README / 关闭讨论抽屉 |
| `Home` | 回到流的开头 |
| 顶部「热门 / 新鲜」·「本周 ▾」 | 切换频道口径 / 时间范围 |
| 左上角「← 返回」 / 浏览器返回键 | 从作者、话题、搜索结果逐级退回上一视图 |
| 点 `#话题` · 点作者头像 | 站内切入话题 / 作者频道流 |
| 顶部搜索图标 / 底部「搜索」 | 打开搜索页（最近搜索 + 热门方向） |
| 底部「频道」 | 语言/主题分组列表 |
| 我的 → 收藏 / 点赞 | Profile 网格，点开仓库预览 |

> 卡片底部的语言行会显示语言、Star 与最近更新时间；双击卡片任意空白处即可点赞。

## 📱 移动端

触摸设备上所有交互目标（话题标签、频道 chip、作者、README 按钮、右侧操作栏）都放大到 **44×44 起**，符合 Apple HIG / Material 的最小可点尺寸；桌面端保持紧凑外观不变（按 `pointer: coarse` 区分，不靠屏幕宽度猜）。

- 逐卡翻页走原生 `scroll-snap`（`scroll-snap-stop: always` 保证一次甩动只翻一张）
- README 面板内滑动只滚面板，滚到底才继续翻页
- 频道页 36 个语言/主题选项超出屏幕时可纵向滚动
- 热门/新鲜切到顶部文本 Tab，时间窗在 Tab 右侧下拉；频道页与搜索页改为可滚动的分组列表/固定搜索栏
- 进入子视图后顶栏 logo 会替换为 44px 的「← 返回」，浏览器/安卓返回键同步生效
- 顶栏、底栏、覆盖层与讨论抽屉适配 `env(safe-area-inset-*)`，刘海屏与底部手势条不遮挡内容

## 📺 频道

| 频道 | 说明 |
| --- | --- |
| 🔥 热门 | 近期仍在活跃维护的高星项目（`pushed:>近N天 stars:>2000`，支持 本周 / 本月 / 近三月 时间窗） |
| 🌱 新鲜 | 最近新建的仓库（`created:>近N天 stars:>10`），看新项目冒头 |
| 🧭 频道 | 语言/主题分组列表，20 种语言 + 16 个主题 + 自定义主题，也可从卡片上的话题/作者一路刷进去 |
| 🔍 搜索 | 固定搜索栏、最近搜索与热门方向列表，关键词结果进入同样的滑动浏览模式 |
| ✨ 推荐 | 登录后根据你 Star 过的仓库统计高频语言/主题，推荐同类宝藏项目，支持"换一批" |
| 🔖 我的 | 头像与收藏/点赞/已刷计数，双 Tab 三列网格，点击查看仓库预览 |

## 🚀 快速开始

```bash
npm install
npm run dev        # 打开 http://localhost:5173
```

**不登录也能刷**：直接浏览热门 / 频道 / 搜索，点赞收藏保存在浏览器本地。
未登录时 GitHub API 限额 60 次/小时（搜索 10 次/分钟），登录后提升到 5000 次/小时（搜索 30 次/分钟）。

### 登录 GitHub（可选，解锁同步 Star + 个性化推荐）

GitTok 提供两种登录方式，都不需要自建后端：

**1. 设备码登录（推荐）**

GitTok 使用 **GitHub OAuth 设备码登录**（无需后端、无需 client secret、无固定回调地址）：

1. 打开 [GitHub OAuth App 创建页](https://github.com/settings/applications/new)，应用名随意，Homepage URL 填 `http://localhost:5173`，回调 URL 可不填
2. 创建后进入应用设置，勾选 **Enable Device Flow**
3. 复制 Client ID：
   ```bash
   cp .env.example .env
   # 编辑 .env，填入 VITE_GITHUB_CLIENT_ID=你的client_id
   ```
4. 重启 `npm run dev`，点击右上角「登录 GitHub」→ 复制设备码 → 完成授权

设备码流程需要访问 `github.com`；如果你的网络访问 github.com 不稳定，可以改用下面的 Token 登录，或者把 `VITE_GH_AUTH_BASE` 指向你自建的代理。

**2. Personal Access Token**

不需要创建 OAuth App：在 GitHub 生成一个勾选 `public_repo` 权限的 Token，粘贴到登录弹窗即可（只依赖 `api.github.com`）。未配置 `VITE_GITHUB_CLIENT_ID` 时，设备码登录会显示创建指引，但 Token 登录始终可用。

登录时会调用 `GET /user` 校验账号；Token 校验失败会提示权限不足或失效，网络异常则保留本地登录态而不是误清 Token。Token 与缓存的公开资料只保存在浏览器 localStorage。

> 标准 OAuth 回调登录需要服务端保存 client secret，会打破当前「零后端」定位；本版本未引入，后续扩展可复用生产环境的 `/gh-auth` 代理。

## 生产部署说明

构建产物是纯静态文件（`npm run build` → `dist/`），但设备码登录需要一个小代理转发请求到 GitHub（浏览器直连 github.com 的 OAuth 端点会被 CORS 拦截）。开发环境由 Vite 代理（`vite.config.ts` 中的 `/gh-auth`）承担；生产环境部署一个几行的 Cloudflare Worker 即可：

```js
export default {
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/gh-auth/')) {
      return fetch('https://github.com' + url.pathname.slice('/gh-auth'.length), req)
    }
    return new Response('not found', { status: 404 })
  },
}
```

然后给前端设置环境变量 `VITE_GH_AUTH_BASE=https://你的worker域名/gh-auth` 重新构建。仓库数据（api.github.com）始终由浏览器直连，不经过代理。

> 如果后续要接入标准 OAuth 一键登录，需要在这个 Worker 上增加回调路由与 token 交换，并把 client secret 保存在服务端环境变量里；当前版本继续使用设备码 / Token。

## 项目结构

```
src/
├─ api/            # GitHub REST 封装：限流、超时、LRU 缓存、请求去重
├─ auth/           # 登录态 Context、设备码 / Token 校验、用户资料缓存
├─ feeds/          # 内容流：trending / language / topic / author / search / recommend
├─ hooks/          # useFeed（分页预取）、useSnapScroll（滚轮/键盘翻页 + README 面板滚动接管）
├─ components/     # FeedViewer、RepoCard、Markdown 懒加载、错误边界、ActionBar、各面板
├─ utils/          # 媒体提取与预载、LRU、已刷记忆、可信度评估、本地存储、toast
└─ styles/         # 暗色主题全局样式
```

## 实现说明

- **数据源**：GitHub 没有官方 Trending API。「热门」用 `pushed:>近N天 stars:>2000` 取"仍在活跃维护的高星项目"——注意不能用 `created:`，那只会得到"最近新建的仓库"（实测 `stars:>10` 与 `stars:>500` 返回同一批结果，阈值被时间窗夹住而失效）；「新鲜」频道则单独用 `created:` 语义。推荐流拉取用户最近 200 个 Star 统计语言/主题后定向搜索并去重；作者流/话题流直接走仓库搜索（`user:` / `topic:`）
- **媒体策略**：README 主图/视频从原文提取并解析到 raw 直链；卡片优先播放 demo 视频（静音自动循环），相邻卡的 README、主图与视频首块（Range 请求）都会提前预载，换图先预载再交叉淡入。**卡片形态（视频/主图/引言）在预载阶段一并判定并缓存**，滑过去时形态一次到位，不会出现"占位图 → 引言 → 主图"的三段跳变
- **API 策略**：README 优先走 `raw.githubusercontent.com` 直链（零 API 额度消耗，未登录也能刷得更久），拿不到才回退 API；Star 状态、搜索结果、README、Issues 均使用有上限的 LRU 缓存与并发去重；API 请求和图片预载都有超时保护；页脚徽标实时展示剩余额度
- **性能**：Markdown 解析器拆成按需加载的独立 chunk（首屏主包 gzip 约 70KB）；离屏卡片使用 `content-visibility` 跳过渲染；非激活视频降级为 `preload="none"`；点赞/收藏按仓库 id 细粒度订阅，不再触发整条信息流重渲染
- **动效**：卡片入场缩短到 0.22s / 10px，图片视频交叉淡入 0.35s；保留点赞爆发、抽屉上滑与 Toast；`prefers-reduced-motion` 下关闭入场、shimmer、kenburns、点赞爆发和弹层动画
- **无障碍**：图标按钮补齐 `aria-label`；登录、讨论、仓库预览弹层使用焦点陷阱并支持 Esc 关闭；Toast 使用 `role="status"`；灰色辅助文字保持足够对比度
- **内容质量**：本地记录最近 500 个已看过的仓库，信息流按「未看优先」降权重排而不是硬过滤；新鲜流对「体积 <32KB + 零 fork + 星数不低」的仓库显示「谨慎打开」并排到页尾
- **登录**：设备码轮询带超时与过期检测；授权成功后和启动时都会通过 `GET /user` 校验账号；网络失败保留 token，并用本地缓存的公开资料继续展示登录态
- **导航回退**：进入子视图时写入 History state，返回按钮与 `popstate` 共用同一份视图快照；刷新后恢复子视图时会自动补一层父级（频道选择器/搜索选择器），避免返回直接退出站点
- **隐私**：Token、缓存的 GitHub 公开资料、点赞、收藏、已刷记录、浏览位置全部只存浏览器 localStorage，没有任何服务器
