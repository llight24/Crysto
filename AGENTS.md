# AGENTS.md — Crysto 开发与界面规范

本文件定义了 **Crysto（本地优先 AI 知识库与 Markdown Diff 审阅工作台）** 的技术架构、视觉系统、布局骨架、交互规范与工程避坑红线。所有 AI 编码助手在新增、修改或重构任何前后端功能与 UI 组件时，必须严格遵守本规范。

---

## 1. 项目概览与技术栈

- **应用形态**：Windows 桌面端优先（无边框自定义标题栏 + 系统托盘），本地优先、离线可用。
- **技术栈**：
  - **桌面宿主**：Tauri v2（Rust、`rusqlite` 本地 SQLite、`walkdir`、`reqwest`、`tray-icon`）
  - **前端框架**：React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Zustand v5
  - **编辑器核心**：TipTap（所见即所得 Markdown 编辑）+ Monaco Editor（代码 / Diff 审阅）
- **常用命令**：
  - `pnpm dev`：仅启动前端 Vite（固定 `http://127.0.0.1:1420`）
  - `pnpm build`：TypeScript 类型检查（`tsc --noEmit`）+ 生产构建
  - `pnpm tauri dev`：启动桌面端开发环境
  - `pnpm tauri build`：完整发布构建并生成 Windows NSIS / MSI 安装包
  - `cargo check --manifest-path src-tauri/Cargo.toml`：校验 Rust 后端编译
- **设计稿来源**：Google Stitch 项目 `Crysto`（`Crysto Design System v2.0`）。UI 改动须与设计稿保持高度一致，增加动效或交互时不得擅自改变既有视觉样式。

---

## 2. 产品定位与审美基调

- **风格定位**：`Precision Minimalist / Technical Workbench`（高精度极简技术工作台）。
- **核心原则**：兼顾长文阅读的编辑呼吸感与 IDE 级的操作精确度。任何 AI 对笔记的修改都必须以可审阅的 Diff 形式呈现，不静默覆盖本地文件。
- **克制原则**：不使用重投影、毛玻璃（glassmorphism）、花哨渐变或装饰性循环动画；依靠 **1px 细边框 + 分层背景色 + 大圆角悬浮岛（`.crysto-island`）** 建立空间层级。

---

## 3. 色彩与双主题规范（Light / Dark）

项目支持浅色与深色（跟随系统或手动切换）两套完整主题，**严禁在组件中硬编码裸色值**，必须使用 `src/styles/globals.css` 中定义的语义化 CSS 变量：

- **主强调色（Electric Cobalt）**：`#1465FF`（`--accent`）
  - 仅用于主 CTA 按钮（如「发送」「接受并写入」「保存修改」）、当前激活的导航/文件项、聚焦环以及「修改（M）」状态标记。
- **浅色模式表面层级**：
  - 画布底色 `--bg-panel` / `--bg-canvas`：`#F6F7F9`
  - 悬浮岛/卡片 `--bg-surface`：`#FFFFFF`
  - 导轨/次级背景 `--rail`：`#EFF1F4`
  - 输入框 `--bg-input`：`#F8F9FB`；悬停 `--bg-hover`：`#E9ECF1`
  - 边框：`--border-subtle` (`#E5E8ED`) / `--border-default` (`#DDE1E7`) / `--border-strong` (`#C4CBD6`)
  - 文字：`--text-primary` (`#192333`) / `--text-secondary` (`#49576B`) / `--text-tertiary` (`#69768A`)
- **深色模式表面层级**（深曜石板岩色，**禁止使用纯黑 `#000000`**）：
  - 应用底色 `--bg-app`：`#0C0D10`；面板 `--bg-panel`：`#111216`；卡片 `--bg-surface`：`#16171C`；浮层 `--bg-elevated`：`#1B1D23`
  - 边框：`--border-subtle` (`#1E2027`) / `--border-default` (`#292C35`) / `--border-strong` (`#3A3E49`)
  - 文字：`--text-primary` (`#E8E9ED`) / `--text-secondary` (`#9BA0AB`) / `--text-tertiary` (`#838A99`)
- **通用语义状态色**（用于 Diff、Git 状态与审阅徽章）：
  - 新增（`--mark-add`）：`#22C55E`（浅底 `#EBF8F1` / 深底 `#12261A`）
  - 修改（`--mark-mod`）：`#1465FF`（浅底 `#ECF4FF` / 深底 `#102239`）
  - 删除（`--mark-del`）：`#EF4444`（浅底 `#FFF0F1` / 深底 `#2A1419`）
  - 警告/待审阅（`--mark-warn`）：`#FFCA05`（浅底 `#FEF7DC` / 深底 `#2B240A`）
- **对比度底线**：正文、辅助文字、快捷键提示与次级图标须满足 WCAG AA（`>= 4.5:1`）。

---

## 4. 字体、排版与本地离线策略

- **严禁外部字体 CDN**：`index.html` 禁止引入 `fonts.googleapis.com` 等外部网络资源，保证离线启动不阻塞、无控制台加载失败。
- **系统字体动态读取**：界面与正文字体、代码与路径字体通过 Rust 命令 `list_system_fonts` 从本机操作系统动态获取，并由 `src/utils/appearance.ts` 实时写入 `--font-ui`、`--font-mono` 与 `--font-body-size`（持久化至 `localStorage`）。
- **默认字体回退栈**：
  - UI 与正文：`Noto Sans SC`, 系统中文无衬线字体（PingFang SC / Microsoft YaHei）
  - 代码、路径、Diff、Git Hash、快捷键、数字计数：`JetBrains Mono` / 系统等宽字体（数字统一配 `tabular-nums`）
- **字号层级**：
  - `headline-lg`：24px / 700 / 行高 32px（文档与工作区主标题）
  - `title-md`：16px / 600 / 行高 24px（二级标题、区块标题）
  - `body-md`：14px / 400 / 行高 22px（正文、对话气泡、菜单项；正文阅读字号支持 12–20px 配置）
  - `label-md`：13px / 500 / 行高 18px（导航标签、按钮、下拉选项）
  - `label-sm`：11px / 400 / 行高 16px（时间戳、辅助说明、免责声明）
  - `mono-md`：12px / 400 / 行高 19px（文件路径、代码块、Diff）
  - `mono-sm`：11px / 500 / 行高 16px（Commit Hash、快捷键徽标）
- **Windows 键位规范**：全站所有快捷键文案统一使用 Windows 风格 `Ctrl`（如 `Ctrl+K`、`Ctrl+D`、`Ctrl+⏎`），**严禁出现 macOS `⌘` 符号**。

---

## 5. 布局骨架与间距密度（`data-density`）

### 5.1 Floating Island Multi-Pane Grid（悬浮岛多栏网格）
- **无边框窗口与顶部拖动区**：
  - `tauri.conf.json` 设置 `decorations: false`，顶栏右侧内置 Windows 窗口控制按钮（最小化 / 最大化 / 关闭）。
  - 顶部悬浮栏及其外围上下左右留白区域统一带有 `data-tauri-drag-region`，确保留白区域与顶栏空白处均可直接拖动窗口。
- **三视图主布局**（`src/App.tsx`）：
  - **变更审阅 (`review`)**：3 栏 `268px | 420px | 1fr`（左侧对话列表 | 中间 AI 对话区 | 右侧 Diff 审阅台，不加多余右侧文件栏）。
  - **笔记库 (`vault`)**：2 栏 `308px | 1fr`（左侧笔记目录树 | 右侧所见即所得阅读编辑器）。
  - **Git 历史回档 (`history`)**：2 栏 `360px | 1fr`（左侧提交时间轴与手动快照 | 右侧变更 Diff 与回档区）。
- **底部状态栏**：轻量化贴底展示 Git 分支与短 Hash、变更/索引状态、`UTF-8 · LF · Markdown` 与自动快照状态。
- **圆角阶梯**：`8px`（徽章/键帽）→ `12px`（常规按钮/输入框/条目）→ `16px`（代码块/卡片/气泡）→ `20px`（悬浮岛主面板，受密度变量控制）→ `24px`（大弹窗与悬浮窗外框）。

### 5.2 三档界面间距密度（`<html data-density="...">`）
通过根节点 `document.documentElement.dataset.density` 驱动全站 CSS 变量（定义于 `src/styles/globals.css`，持久化于 `crysto:appearance`，默认 `relaxed`）：
- **宽松 · 悬浮卡片 (`relaxed`)**：外边距/面板间距 `16px`，面板内边距 `20px`，大圆角 `20px` + 悬浮阴影，目录与表格行高舒展。
- **标准 · 平衡视图 (`standard`)**：外边距/面板间距 `12px`，面板内边距 `14px`，圆角 `16px`，中等列表与正文行高。
- **紧凑 · 高信息密度 (`compact`)**：外边距/面板缝隙 `6px`，面板内边距 `10px`，圆角 `10px` 且去除冗余阴影，收紧目录树、表格、Diff 与状态栏行高以展示更多信息。

页面外壳、顶栏、侧边栏目录、正文阅读区和状态栏必须复用 `--shell-pad`、`--pane-gap`、`--panel-pad`、`--panel-gap`、`--row-py`、`--dir-py`、`--reader-px`、`--reader-py`、`--statusbar-*` 等密度变量，确保下拉框切换后全站实时生效。

---

## 6. 核心交互与组件约定

### 6.1 桌面端原生体验
- **禁止网页式误选文本**：`html, body, #root` 全局 `user-select: none`，仅在 `input`、`textarea`、`[contenteditable]`、`.composer-editable`、`.crysto-wysiwyg`、`.ProseMirror`、`.monaco-editor` 内允许文本选择。
- **禁用网页默认右键菜单**：`src/App.tsx` 全局拦截 `contextmenu` 默认行为（冒泡阶段），避免空白处弹出 WebView2 的「返回/刷新/另存为/打印/检查」菜单，同时不阻断组件自定义右键菜单。
- **应用图标与系统托盘**：任务栏与系统托盘图标统一由 `icon/app_icon.svg` 生成；托盘支持左键呼出主窗口、右键菜单（显示主窗口 / 退出 Crysto）。

### 6.2 顶部导航与全局搜索
- **弹性标签指示条**：顶栏「变更审阅 / 笔记库 / Git 历史回档」使用双弹簧阻尼 WAAPI 指示条 `.eti-bar`（`src/utils/elasticTabIndicator.ts`，前沿刚度 `300` / 阻尼 `20`，后沿刚度 `90` / 阻尼 `17`，连点继承实时位置与速度，支持 `prefers-reduced-motion` 与无脚本回退）。**仅作用于顶栏指示条，严禁给下方主体工作区增加页面切换位移动效**。
- **全局搜索弹窗**：点击顶栏搜索胶囊或按 `Ctrl+K`（支持自定义快捷键）弹出独立 `<dialog>`（`GlobalSearchDialog.tsx`），支持文件名与全文检索及键盘导航，**不要切换到笔记库左侧搜索框**。

### 6.3 AI 对话区与通用上拉框
- **启动即定位底部**：`MessageList.tsx` 初次加载与切换对话时使用 `instant` 直接停留在最新消息底部，仅在同一会话追加新消息时平滑滚动。
- **极简输入框**：主对话输入框卡片下方不额外堆叠权限说明提示行。
- **统一 Portal 上拉框**：主对话区（`Composer.tsx`）与笔记库 AI 悬浮窗（`VaultAiFloatingAssistant.tsx`）底部的「写入权限」与「模型选择」均使用统一的 Portal 上拉框（`WritePermissionMenu.tsx`、`ModelSelectorMenu.tsx`）：
  - **写入权限**：请求审阅 / 自动审阅 / 完全访问。
  - **模型选择**：支持「收藏模型」置顶分组、悬停星标收藏/取消收藏、供应商分组、悬停级联「思考等级」子菜单及「管理模型…」入口。

### 6.4 笔记库目录树（`VaultExplorer.tsx`）
- **多层级对齐**：展开的子目录统一由子容器缩进（`ml-[15px] pl-[6px] border-l`）并引出 1px 左侧引导线，5 层以上收敛缩进；同级文件夹与文件图标像素级左对齐，全链路 `min-w-0` + `overflow-x-hidden` 防止长文件名错位。
- **按住图标拖动快速折叠/展开**：按住任意文件夹图标上下滑动经过其他目录时，连续统一折叠或展开所经过的目录；单击文件夹行仍正常切换单个目录。
- **笔记拖拽切换目录**：基于 Pointer Events（不受 WebView2 原生文件拖放拦截影响），按住笔记拖动超过 6px 显示跟随胶囊，拖至目标文件夹或目标文件夹内的任意笔记上松手即可移动（调用 Rust `move_note` 命令，具备路径越界校验、防同名覆盖与可选 Git 快照），悬停已折叠目录 500ms 自动展开，拖动子目录笔记时底部出现「松开以移至根目录」落点区。

### 6.5 所见即所得编辑器（WYSIWYG）
- **无「编辑」切换按钮**：笔记库打开即直接所见即所得编辑（TipTap），不单独提供阅读/编辑模式切换按钮。
- **斜杠命令面板（`SlashCommandMenu.tsx`）**：
  - 顶部为 6×2 快捷指令网格，分隔线下方为「全部块命令」与「AI 与知识库」分类列表。
  - 兼顾中文输入法用户，**在行内任意位置输入英文 `/` 或中文 `、` 均可触发**（自动跳过 `http://` 等 URL 协议及代码块内部）。
- **块级拖拽手柄（`BlockDragHandle.tsx`）**：
  - 仅在悬停到逻辑块（段落、标题、代码块、**每一条独立的有序/无序/待办列表项**以及多段落引用中的子段落）时在左侧槽位显示单一拖拽手柄（`GripVertical`），移开即隐藏；**严禁在旁边并排放置 `+` 号按钮**。
  - 同一段落/列表项内部因宽度自动折行的多行文本归属同一个手柄（对齐首行左侧），而换行后的新段落/新列表项必须独立触发。
  - 支持按住手柄拖拽重排块，支持右键（及点击）弹出**左边缘对齐手柄**的块操作菜单：删除（`Del`）、创建副本（`Ctrl+D`）、转换为（二级子菜单：段落、标题 1–5、有序列表、无序列表、待办、引用、代码）、生成块链接、复制为 Markdown、在下方插入空行。

### 6.6 右下角悬浮 AI 助手（`VaultAiFloatingAssistant.tsx`）
- 触发按钮为纯蓝底（`--accent`）白色星芒图标的 `48×48px` 圆形悬浮按钮，不使用渐变或光球。
- 展开窗口顶部仅保留「新建对话」与「关闭」两个极简按钮（不加最大化按钮）；AI 回复下方固定提供「复制」「插入」「重新生成」；底部接入统一权限与模型收藏上拉框及居中小字免责声明「内容由AI生成，仅供参考」。
- **支持手动缩放与边界约束**：可从顶部边缘、左侧边缘及左上角手柄自由拖拉调整宽高，限制在 `360–760px`（宽）× `320–760px`（高）且不超出当前阅读面板可用空间，尺寸持久化至 `localStorage`，双击手柄/边缘可恢复默认尺寸。

### 6.7 偏好设置弹窗（`SettingsDialog.tsx`）
- 左侧 5 大分类导航：**模型与 API、本地笔记库、Git 与快照、外观与主题、快捷键**；底部固定状态提示与操作按钮。
- 所有下拉框统一使用 `.crysto-select` 样式（兼容 `appearance: base-select` 与标准回退）。
- **快捷键设置**（`ShortcutsSettingsPanel.tsx` + `src/utils/shortcuts.ts`）：支持命令筛选、点击键帽实时录制、冲突检测告警（存在冲突时禁止保存）、单项重置与全部恢复默认，保存后全局实时生效。

---

## 7. 工程约束与避坑红线

1. **防白屏 — Vite / Tauri 绑定一致性**：`vite.config.ts` 的 `server.host` 必须为 `host || "127.0.0.1"`，`src-tauri/tauri.conf.json` 的 `devUrl` 必须为 `http://127.0.0.1:1420`，避免 Windows 下 `localhost` IPv4/IPv6 解析错配导致 WebView2 白屏。
2. **防崩溃 — Zustand v5 + React 19 选择器纪律**：**严禁**在 Zustand selector 中调用每次返回新对象引用的派生函数（如 `useSettingsStore((s) => s.getActiveModel())`），否则会触发 `useSyncExternalStore` 无限重渲染（`Maximum update depth exceeded`）导致白屏。应订阅原始字段或解构 store 后在组件体内调用。
3. **保留全局错误兜底**：`src/main.tsx` 保持 `RootErrorBoundary` 包裹 `<App />`，避免运行期未捕获异常静默白屏。
4. **动效与无障碍**：状态切换 `100ms ease-out`，浮层展开 `200ms cubic-bezier(0.2, 0, 0, 1)`，收起 `150ms cubic-bezier(0.3, 0, 1, 1)`；仅过渡 `transform`、`opacity` 与颜色；所有浮层支持 `Escape` 关闭与点击外部收起；遵循 `prefers-reduced-motion`。
5. **改动边界**：局部修改时不得破坏相邻区块布局、既有 CSS Token 命名或 Tauri IPC 契约；每次改动完成后至少执行 `pnpm run build`（涉及 Rust 时同步执行 `cargo check --manifest-path src-tauri/Cargo.toml`）验证零错误。
