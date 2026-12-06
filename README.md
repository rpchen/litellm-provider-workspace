# litellm-provider

围绕 **LiteLLM provider 插件**的工作区总仓库。它把三个相关的独立项目放在同一个目录下，让"一个需求需要同时改多个项目"的场景更顺手。

用户只需要填 LiteLLM 地址和 API Key，插件就会自动发现有哪些 provider、协议、模型、能力和推理档位，并跟随 LiteLLM 端的变化。

## 包含的项目

| 项目 | 作用 | 面向谁 |
|---|---|---|
| [litellm-discovery-core](https://github.com/rpchen/litellm-discovery-core) | 与宿主无关的模型发现与元数据核心：把 LiteLLM 的模型信息整理成统一的模型描述 | 两个插件的开发者 |
| [opencode-litellm-provider](https://github.com/rpchen/opencode-litellm-provider) | OpenCode 插件 | OpenCode 用户 |
| [pi-litellm-provider](https://github.com/rpchen/pi-litellm-provider) | Pi 扩展 | Pi 用户 |

两个插件在构建时取 core 的 `main`，把它编进自己的发布产物，并记录所用的 commit。**用户安装插件时不需要 core，也不需要这个总仓库。**

## 项目规则入口

- AI 代理与贡献者的总约定从根 [AGENTS.md](AGENTS.md) 开始；跨仓库架构见 [docs/architecture.md](docs/architecture.md)，已确认的决策见 [docs/decisions.md](docs/decisions.md)。
- 进入某个子仓库工作前，先读那个仓库自己的 `AGENTS.md`，以它为准。
- 工作流 skills（事实基线 / 跨仓库变更 / retrospective）只维护在 `.agents/skills/`，是工具中立唯一副本；本仓库不使用 agent 专属目录存放项目规范。

## 这个仓库是怎么用的

三个子项目在各自的 GitHub 仓库里独立开发、评审、发版；本仓库只是把它们并排放好，并提供跨项目的协调工具和文档。子目录不会被提交进本仓库（已 gitignore），也不使用 git submodule，所以不用担心历史混在一起。

**跨仓库的工作从 workspace 根目录开始规划**（先读根 `AGENTS.md` 的依赖方向）；**单仓库的工作直接进入对应子仓库进行**，遵守它自己的 `AGENTS.md` / `CONTRIBUTING.md`。

### 第一次使用（Bootstrap）

```powershell
git clone https://github.com/rpchen/litellm-provider-workspace.git litellm-provider
cd litellm-provider
.\scripts\bootstrap.ps1
```

`bootstrap.ps1` 会按 `workspace.json` 把三个产品仓库 clone 成当前目录下的子目录（workspace 不使用 submodule，子目录也不会被提交进本仓库）：

- 已存在的子仓库只做检查，不会被覆盖或重新 clone；
- 有未提交修改的子仓库只报告 dirty，不会 reset / clean / stash；
- origin 指向其他仓库时直接 fail closed，不改 remote、不删目录；
- 只报告开发工具前提（Node / npm / Bun / gh / openspec），不自动安装任何软件。

依赖安装与提交前校验仍按各子仓库约定执行（也可用 `node scripts/workspace.mjs install` / `verify`）。

### 日常命令

```sh
node scripts/workspace.mjs status                  # 一眼看三个项目的分支、未提交修改、与远端的差异
node scripts/workspace.mjs fetch                   # 三个项目各自 git fetch
node scripts/workspace.mjs verify                  # 按各项目约定的顺序做提交前校验
node scripts/workspace.mjs verify litellm-discovery-core   # 只校验某一个
node scripts/workspace.mjs exec -- git log -1 --oneline    # 在三个项目里各执行一条命令
```

需要 Node.js 22、Bun 1.3，以及 `openspec` 命令行（各项目的 `validate:spec` 会用到）。

### 一个需求要改多个项目时

1. 先看 [AGENTS.md](AGENTS.md) 的"依赖方向"：通常先改 core，合入 `main` 后再改两个插件。
2. 每个受影响的项目各开一个功能分支、各自提 PR，在各自仓库里提交。
3. 跨项目的方案讨论、共享规则的变更，沉淀在本仓库的 `AGENTS.md` / `docs/` / `.agents/skills/`；产品 specification 不在本仓库定义，只存在于各子仓库自己的 OpenSpec。

更多约定见 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [docs/decisions.md](docs/decisions.md)。

## 代码索引

已有 `.codebase-memory/` 索引随仓库共享；新仓库由用户显式选择。Codex、OpenCode v2、Pi 和 Claude Code 的用户级接入、工具启动时同步，以及 Release 图谱附件流程见 [docs/codebase-memory.md](docs/codebase-memory.md)。

首次接入先运行 `npm ci --ignore-scripts`，再运行 `node scripts/install-codebase-memory-clients.mjs`。安装器保留原始配置备份；重启客户端后，本地路径派生索引由持久 MCP 会话自动更新。重新运行安装器时，若生成内容有变化，会先备份再覆盖已有的 Pi 扩展 `cbmem.ts`。生成的扩展使用执行安装器时的 Node.js 绝对路径，适用于原生 Pi 和由 Node.js 启动的 Pi。Node.js 路径变更后需要重新运行安装器。

持久 MCP 传输保留源码片段和搜索结果中的中文及 emoji，响应分块不会改变这些内容。

## 每次 PR 后的代码索引

已显式选择的仓库在每个 main 提交通过完整 CI 后，将准确 SHA 的索引发布到 `codebase-memory-index` 分支。新任务先用 `prepare_codebase_task` 同步最新 main 和对应索引；授权合并后用 `finish_codebase_task` 验证本地与远端一致。四客户端共用这两个 MCP 工具，原生工作缓存不会进入源码 PR。详见 [代码索引流程](docs/codebase-memory.md)。

### main 索引同步的安全检查

新任务/合并收尾会在索引下载后及返回 ready 前重新核验远端 main，记录最终核验时刻；分支或源码并发变化会保留工作并失败。发布任务按完整 SHA 隔离排队，快照从固定干净检出生成。已选择子仓的损坏 metadata 会阻止整体 ready；缺失工作 artifact 必须成功恢复。共享缓存竞争只复用完整且身份/校验一致的赢家。四客户端共用 MCP 失败门禁；每次新任务调用 prepare 仍需代理遵循 AGENTS，不能把安装配置当作宿主级强制任务拦截。详见 [索引说明](docs/codebase-memory.md#本轮审核后的同步安全边界)。
