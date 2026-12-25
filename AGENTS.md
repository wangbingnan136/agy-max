# agy-max Engineering Constraints

本文件位于仓库根目录，Antigravity 会将其作为当前工作区（及子目录）的默认常驻规则自动加载。

## 1. 核心约束：保持 `agy-max`、`agy-max-plugins` 与 Antigravity 宿主解耦

Antigravity 客户端更新非常频繁。任何高耦合实现都会在宿主每次发版后演变为反复返工与连环回归。所有设计与修改必须优先从架构根源降低耦合，而非打临时补丁：

- **最小化对 Antigravity 内部实现的依赖**：
  - 优先使用宿主相对稳定的公共层：核心服务（如 `storageService`、公开上下文 Service）、语义化 `data-testid`（统一经 `adapter.dom` 访问，确保可被签名热更的 `compat-rules.json` 覆盖）、宿主主题 CSS 变量，以及 Max 内置 UI 组件库（`lib/native-ui-kit.js`）。
  - 避免新增对宿主压缩短名、本地化文案/多语言 `aria-label`、特定 DOM 层级或 React Fiber 内部 Hook 顺序的强耦合；若为兼容旧版宿主不得不保留读取逻辑，只能作为**降级兜底**，不能作为主路径。
- **单一事实来源（Single Source of Truth）**：
  - 凡是 Antigravity 已经原生管理的状态（例如侧栏折叠状态 `sidebar_collapsed_sections`、分页展示 `sidebar_section_display` 等），应优先直接同步/读写宿主原生状态，**禁止**在插件里维护一套与宿主互相覆盖、互相打架的平行影子状态。
- **严守核心与插件边界**：
  - `agy-max`（核心/宿主）保持插件无关，只暴露中性的扩展点、能力查询（`hasCapability`）与故障隔离边界，不硬编码具体功能插件的名称、样式或业务策略。
  - `agy-max-plugins`（功能插件）通过核心总线注册服务与 Hook 协作，不跨插件耦合私有 DOM 属性，也不绕过核心封装重复抓取宿主内部对象。
- **局部降级、绝不连坐**：
  - 任一宿主兼容点失效时，只允许对应单个能力优雅降级，不得阻塞窗口启动、不得劫持或破坏 Antigravity 原生交互。

## 2. 根因修复原则（拒绝临时性修补）

- **治本优先**：遇到宿主更新或交互冲突导致的 Bug，先追问「为什么依赖了易变细节 / 为什么出现双写冲突」，从接口、状态归属或生命周期上根除隐患，而不是靠叠加更多选择器特判、魔数偏移量或轮询重试去遮掩症状。
- **严格生命周期与零残留**：
  - 凡向宿主页面注入 DOM、`<style>`、`MutationObserver`、Store 订阅或事件监听的控制器，必须做到：
    1. **单实例接管**：同一 `document` 只允许一个活跃实例，新实例初始化前自动销毁旧实例，杜绝并发/热重载/调试遗留导致的僵尸实例。
    2. **完整回收**：关闭功能或 `dispose()` 时，必须通过 `AbortController` 或显式解绑清除所有挂载在宿主 DOM 上的监听器，并移除全部注入节点、样式表与自定义属性；禁用状态下若检测到页面残留，也应自愈清理。
    3. **禁用即透明**：任何事件处理器在 `!enabled || disposed` 时必须第一时间 `return`，绝不允许调用 `preventDefault()` 或 `stopPropagation()` 吞掉 Antigravity 原生点击。
- **实窗调试卫生**：通过 CDP 排查实时运行中的 Antigravity 窗口时默认只读；严禁在活窗口里遗留未销毁的控制器或观察器。

## 3. 验证要求

- 修改核心后运行 `npm test`（必要时运行 `npm run check:compat`），修改插件后同步在 `agy-max-plugins` 运行对应测试套件。
- 涉及生命周期、状态同步或宿主兼容的修复，必须补充可复现原故障的单元测试（包含关闭、重复初始化与残留自愈路径）。
