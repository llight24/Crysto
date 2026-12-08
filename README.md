# Crysto

**本地优先的 AI Markdown 笔记与 Diff 审阅桌面工作台**

Crysto 是一款基于 Tauri 2 构建的桌面端知识整理工具。你可以将网页链接、文本片段、图片或本地笔记作为素材交给 AI 整理，所有改动都会先以 **Diff 对比视图**呈现，经你审阅确认（Accept）后再写入本地 Markdown 笔记库，并支持自动创建 Git 快照，确保你的知识资产始终安全、可控、只存在自己的磁盘上。

## 核心特性

- **本地优先，零厂商锁定**：直接挂载任意本地目录作为 Markdown 笔记库（可与 Obsidian 等本地笔记软件无缝共用），数据完全保存在你的磁盘。
- **AI 素材整理与多模态输入**：支持在对话中引用笔记库文件、附加图片素材或抓取网页正文并自动转为 Markdown，由 AI 协助提炼、改写与归档。
- **可视化 Diff 审阅工作台**：内置 Monaco Editor Diff 对比视图、源码编辑与实时 Markdown 预览，AI 的每一处增删改都清晰可见，拒绝静默覆盖。
- **Git 自动快照与历史回档**：支持一键初始化笔记库 Git 仓库，可在每次 Accept 写入前或发送消息前自动提交快照，随时查看历史版本并安全回档，同时支持配置远程备份。
- **灵活的多模型接口**：兼容 OpenAI、Anthropic、Gemini 及本地 Ollama 接口；支持一键拉取模型列表、单服务多模型切换、连接测试，以及请求头、温度、Top P、上下文长度、超时等高级参数配置。
- **多主题外观**：支持深色、浅色与跟随系统三种外观模式。

## 技术栈

- **桌面端**：[Tauri 2](https://v2.tauri.app/)（Rust、`rusqlite`、`reqwest`、`scraper`、`htmd`）
- **前端**：React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Zustand
- **编辑与预览**：Monaco Editor、TipTap、`react-markdown`

## 快速开始

### 环境要求

- [Node.js](https://nodejs.org/) >= 18 & [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/tools/install) 工具链（用于 Tauri 编译）
- Windows 需安装 WebView2 Runtime（Windows 10/11 通常已自带）

### 本地开发

```bash
# 克隆仓库
git clone https://github.com/llight24/Crysto.git
cd Crysto

# 安装前端依赖
pnpm install

# 启动 Tauri 桌面端开发模式
pnpm tauri dev
```

### 打包构建

```bash
pnpm tauri build
```

构建产物默认输出在 `src-tauri/target/release/bundle/` 目录下（Windows 下包含 NSIS `.exe` 与 `.msi` 安装包）。

## 项目结构

```text
Crysto/
├── src/                    # 前端源码（React + TypeScript）
│   ├── components/
│   │   ├── chat/           # 对话区、输入框、模型与笔记库切换器
│   │   ├── layout/         # 顶栏与分栏布局
│   │   ├── review/         # Diff 审阅、Monaco 编辑器、Markdown 预览、Git 历史、目录树
│   │   ├── settings/       # 设置弹窗与模型配置表单
│   │   └── ui/             # 通用基础组件
│   ├── services/           # LLM 客户端、笔记整理 Agent、Tauri IPC 封装
│   ├── store/              # Zustand 状态管理
│   └── styles/             # 全局样式与主题变量
├── src-tauri/              # Rust 后端（文件读写、SQLite、Git、网页抓取、HTTP 代理）
└── ui/                     # UI 设计稿
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
