# 原生远程项目

codexhost 可以复用 Codex Desktop 已建立的原生远程项目连接。它不会另建 SSH、Relay、端口转发或 codexhost 网络端点。

当前首批验收范围是：macOS ARM64 作为查看端，连接拥有项目的 Linux x64 机器。Windows 远程互操作暂缓支持。

## 拓扑与安装

两台机器都必须具备：

1. 受支持的 Codex Desktop；
2. 已配置并可正常使用的 Codex Desktop 原生机器连接；
3. 已安装 codexhost，并通过 codexhost 启动 Codex Desktop。

请在两台机器上分别安装与其平台匹配的 codexhost 包。macOS 可使用 DMG 或 npm 包；Linux x64 使用 npm 包，详见 [Linux 说明](linux.zh-CN.md)。启动前在两台机器上分别运行 `codexhost inspect`，确认本机的 Desktop 安装能被识别。

每个 Harness 及其 CLI 只需安装在实际执行它的机器上。例如，即使输入框显示在 macOS 上，Linux 所拥有的项目也可以使用安装在 Linux 上的 Pi 或 Claude Code。只在查看端 Mac 安装这些 Harness，并不会让它们出现在 Linux 项目中。

## Host 归属与隔离

Codex Desktop 会标识每个输入框所属的原生 Host。codexhost 只选择与该 Host 精确匹配的原生请求管理器，并通过现有 Desktop 连接发送能力发现和会话请求；不会根据路径或机器名猜测归属。

对于远程项目，以下所有 Harness 执行状态都归远端机器所有：

- Harness 安装与 CLI 二进制；
- Account、凭据、环境变量与 Provider 配置；
- Harness 配置、MCP Server、Hook 和 Skill；
- 项目工作目录（`cwd`）、文件与文件系统权限；
- Permission Mode、Approval Request 及其他 Harness 交互；
- Harness 进程、子进程、Native Session、Model Catalog 和 Usage 状态。

查看端只负责渲染 Codex Desktop UI 并转发原生交互。远程路径对查看端是不透明的。codexhost 不会复制、同步、规范化或转换以上内容，尤其不要把查看端凭据复制到远端作为规避方案。

系统**不会回退到本地 Harness**。远程输入框绝不会使用查看端的 Harness、CLI、凭据、配置、MCP Server、Hook、Skill、工作目录、权限策略或进程。

## 兼容性与 UI 策略

远程能力发现当前使用 codexhost 远程协议主版本 `1`。只有协议主版本受支持、返回的原生 Host ID 与请求完全一致、且 Harness 检查结果有效时，响应才会被接受。响应中的未知字段会为前向兼容保留容忍。

远程输入框存在期间，能力会以五秒为间隔进行有界重新检查；共享同一个精确原生 Bridge 的并发刷新会被合并。刷新只重新检查能力，绝不会安装或升级 codexhost、Harness 或 CLI。远程安装与升级始终需要运维者显式执行。

如果远端 codexhost 未安装、已停止、不可达、响应格式错误、Host 不匹配或协议不兼容，输入框会保持与原生 Codex Desktop 完全一致：

- 不挂载 codexhost 的 Agent 或 Model 选择器；
- 不在输入框区域添加占位符或警告；
- 不把请求回退到本地外部 Harness。

能力发现尚未完成时也使用同样的静默原生 UI。若 Host 归属变化、原生请求管理器消失或后续刷新失败，codexhost 控件会被移除，原生控件会恢复。原生 Codex 仍由 Codex Desktop 正常提供。

握手不会自动升级任何一台机器。如两端不兼容，请自行安装彼此兼容的 codexhost 版本，并重新启动两端 Desktop。

## macOS ARM64 查看端 ↔ Linux x64 远端验收

请使用同一次 Feature Artifact 工作流产生的 macOS 与 Linux 包。

1. 在查看端 Mac 安装 macOS ARM64 包；在 Linux 安装 Linux x64 的两个 npm Tarball（Meta 包与平台包）。
2. 在 Linux 安装并登录 Pi 与 Claude Code。至少让一个 Harness 只存在于 macOS 或明确不安装在 Linux，以便观察 Host 隔离。
3. 两台机器都通过 codexhost 启动 Codex Desktop，再确认 Desktop 原生连接在线。
4. 在 macOS 打开一个原生归属于 Linux 的项目，确认选择器只列出 Linux 上已就绪的 Harness，不出现仅安装在 macOS 的 Harness。
5. 分别启动 Pi 与 Claude Code Thread；在 Linux 验证 `cwd`、命令进程、配置、凭据、MCP Server、Hook、Skill、权限、流式输出、取消以及至少一次 Approval Request 都来自 Linux。
6. 打开 Mac 本地项目，确认 Harness 列表和进程仍只属于 Mac。
7. 退出 Linux 上的 Desktop/codexhost 进程。macOS 上的 Linux 项目输入框必须恢复原生 UI，不显示 codexhost 选择器或警告，也不能使用 Mac Harness。
8. 通过 codexhost 重新启动 Linux。原生连接恢复后，兼容控件应在有界能力刷新后重新出现。
9. 维护者验收还应使用不兼容协议 Fixture 重复测试，并确认仍是相同的静默原生行为。

## 故障排查

远程发现失败按设计不会在输入框显示诊断。请在输入框之外排查：

1. 确认项目确实归属于预期的原生 Host，且 Codex Desktop 原生连接本身可以工作，不要先假设问题来自 codexhost。
2. 在**两台**机器上分别运行 `codexhost inspect`。它只报告本机 Desktop 身份、版本、可执行文件与进程 ID，不会检查另一台机器。
3. 完全退出受影响机器上的 Codex Desktop，然后在终端运行 `CODEXHOST_STARTUP_TRACE=1 codexhost`，从 stderr 收集有界启动诊断。
4. 在拥有项目的远端机器上，确认所需 Harness/CLI 已安装、已认证、已配置，并能在远程项目目录中使用。
5. 确认两端 codexhost 包来自兼容构建。方法缺失、协议主版本错误、响应格式错误或 Host ID 不匹配都会按设计表现为原生 UI。
6. 先重新启动远端，等待原生连接恢复，再在查看端重新打开或切回远程输入框。

不要因为看不到选择器，就在本机安装或运行本应属于远端项目的 Harness。提交问题时请保留终端输出和工作流 Artifact 版本。

## 回滚

验收前请记录两台机器当前安装版本，并保留之前的 DMG 或 npm 包。回滚步骤：

1. 完全退出两台机器上的 Codex Desktop 与 codexhost；
2. 在 macOS 恢复旧版应用/包，在 Linux 重新安装之前的精确 npm 版本；
3. 在两台机器上分别运行 `codexhost inspect`；
4. 通过 codexhost 重新启动两端，先验证本地项目，再重新打开原生远程项目。

回滚不会迁移或复制 Harness 状态。凭据、配置、MCP、Hook、Skill、文件和 Native Session 始终留在其所属机器上。
