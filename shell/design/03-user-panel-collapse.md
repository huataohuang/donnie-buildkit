# 设计 03 · 用户面板（左侧 Sidebar）收缩模式

> 用户需求：改造 Donnie 用户面板为「可收缩」，节约左侧空间；先规划收缩状态下显示什么，展开后恢复原貌。
> 状态：设计已批准（方案 B），进入实现准备。
> 姊妹设计：`02-control-panel-collapse.md`（右侧控制面板收缩）。主题变量沿用 `--dsw-alias-*` 体系。
>
> **⚠ v2 修订（探查后）**：对宿主 app.asar 的只读探查（见 §八）推翻了本文 §二/§四 的多个前提——**原生已自带完整 rail 收缩机制**（Ctrl+B、56px 轨道、36px 图标钮、workspace rail 入口、footer slot `wide` 参数）。实现量大幅缩减：核心改动只剩插件 FooterAccountCard 的 rail 紧凑分支。§八/§九/§十为探查结论与修订后的实现清单，与 §二/§四 冲突处以 §八 为准。

## 一、现状诊断（已查证源码）

### 1.1 布局与注入点

- 布局框架 `ui-layout/AppFrame.tsx`：三列 grid `sidebar | center | rightbar`。
- 原生存在 `SIDEBAR_AUTO_COLLAPSE` 机制：窗口宽度不足时 sidebar 自动收起/抽屉化——**这是宿主内唯一现成的收起线索**，但它只响应窗口宽度，不响应用户手动意图，且完整 client 源码不在本工作区（宿主安装包内）。
- 侧边栏品牌位与底部账户卡由品牌插件 `donnie-plugin/client.js`（v0.8）经 ModuleLoader slots 注入：
  | Slot | 组件 | 说明 |
  |---|---|---|
  | `sidebar.brand.mark` | `DonutMark` | 甜甜圈 SVG logo，尺寸可传参（默认 28px） |
  | `sidebar.brand.name` | `BrandName` | "Donnie" 文字 |
  | `sidebar.footer.action` | `FooterAccountCard`（id `donnie-account-card`） | 账户卡：头像/昵称、¥余额+充值、近24h消耗、预计可用、套餐、额度进度条；数据来自 localStorage `donnie.*` 快照 + imatrix API 3 分钟轮询 |
- 插件已注入 `USAGE_STEPS` 五档「用量红绿灯」配色（0/30/50/70/90 分档，绿/蓝/黄/橙/红），本设计的收缩态色点直接复用这套分档，不新增配色体系。

### 1.2 面板内容清单（展开态，自上而下）

1. 品牌头部：DonutMark + "Donnie"
2. 「新会话」按钮（图标+文字）
3. 菜单项 ×5：插件、自动化任务、上下文洞察、律师工作台、更多
4. 「工作区」分区标题（右侧搜索/筛选/新建三个小图标）+ 会话列表（标题、时间戳，当前项高亮）
5. 底部常驻账户卡（FooterAccountCard）

**关键约束**：原生 sidebar chrome 组件在宿主安装包内，工作区仅有 tier1/tier2 覆盖包（ui-chat、ui-conversation、ui-settings-account、ui-settings-models、ui-plugin-manager）。**实现阶段第一步必须是定位原生 sidebar chrome 组件**（线索：`AppFrame.tsx` 引用的 sidebar 列实现、ModuleLoader sidebar slots 的挂载点、`SIDEBAR_AUTO_COLLAPSE` 常量的定义处）。

## 二、设计方案：收缩态（左缘 44px 图标竖条 rail）

### 2.1 形态选型

收缩态采用 **rail（竖向图标条）** 而非 02 号的 overlay tab。理由：右侧控制面板收缩后本身没有可展示内容，只能收成一个小 tab；而左侧 sidebar 收缩后仍有大量可操作控件（新会话、菜单入口、会话切换、账户健康），这些控件本身就是信息，值得占一个常驻窄轨道。因此：

- rail 是 **grid 真实轨道成员**：`44px | 1fr | (rightbar)`，center 横向空间被释放约 200px（原生 sidebar 展开宽度按 ~240px 计）。
- **不移除任何 DOM**：收缩 = 轨道收窄 + 原 sidebar 内容容器 `overflow: hidden` + rail 层显示，展开 = 轨道恢复。这是「展开恢复原貌」的结构性保证（见 §3）。

```
展开态                       收缩态（rail）
┌──────────┬──────────┬──┐   ┌──┬──────────────┬──┐
│ ◍ Donnie │          │  │   │ ◍│              │  │
│ [＋ 新会话]│  center  │右│   │ ›│              │右│
│ ▣ 插件    │          │  │   │ ＋│             │  │
│ ⚙ 自动化  │          │  │   │ ▣│              │  │
│ ◎ 洞察    │          │  │   │ ⚙│              │  │
│ ⚖ 律师台  │          │  │   │ ◎│              │  │
│ ⋯ 更多    │          │  │   │ ⚖│              │  │
│ ── 工作区 ─│          │  │   │ ⋯│              │  │
│ ▤ 会话A   │          │  │   │ ─┬─┬─┬─┬─      │  │
│ ▤ 会话B   │          │  │   │ ●│              │  │
│ ▤ 会话C◀  │          │  │   │ ●◀│             │  │
│ ┌───────┐ │          │  │   │ ●│              │  │
│ │账户卡  │ │          │  │   │ 🟢│             │  │
│ │¥12.34 │ │          │  │   │ (头像+色点)     │  │
└──────────┴──────────┴──┘   └──┴──────────────┴──┘
grid: 240|1fr|R              grid: 44|1fr|R
```

### 2.2 收缩态逐区块呈现（用户点名先规划的部分）

| # | 区块 | 展开态 | 收缩态呈现 | 保留/牺牲 |
|---|---|---|---|---|
| 1 | 品牌头部 | DonutMark(28) + "Donnie" | 仅 DonutMark(24) 居中；其下紧贴一个「展开」chevron 按钮（›），与「收缩」按钮（«）对位 | 保留品牌识别；牺牲文字名（无需找回，人人认识 logo） |
| 2 | 新会话 | 图标+「新会话」 | 仅 ＋ 图标按钮，tooltip「新会话」 | **必须保留**（最高频操作）；牺牲文字 |
| 3 | 菜单 ×5 | 图标+文字，当前路由高亮 | 仅图标竖排，间距 8px；**当前路由高亮态保留**（左侧色条或图标着色，走 `--dsw-alias-brand-primary`）；tooltip 显示名称 | **必须保留**五个入口与高亮（导航核心）；牺牲文字（tooltip 找回） |
| 4 | 工作区列表 | 分区标题+3 小图标+条目（标题/时间戳/高亮） | **分区标题与搜索/筛选/新建三个小图标牺牲**（展开后使用；避免 rail 出现二层交互）；每条会话收缩为 24px **头像圆点/首字符圆点**竖列，间距 6px；**当前选中项保留高亮环**（`--dsw-alias-brand-primary` 2px 描边）；点击仍可直接切换会话；hover 浮出气泡显示标题+时间戳 | **必须保留**当前会话标识与切换能力；牺牲标题、时间戳（hover/展开找回）、三个管理小图标（展开找回）、分区标题 |
| 5 | 账户卡 | 头像/昵称、¥余额大字+充值、近24h消耗、预计可用、套餐、额度进度条、进入平台 | 压缩为 **24px 头像 + 余额红绿灯色点**（8px 圆点，复用 `USAGE_STEPS` 五档配色，按 quotaUsed/quotaTotal 比例取档）；hover 浮出气泡：完整显示余额、近24h消耗、预计可用、套餐、额度进度条，气泡内保留「充值」「进入平台」文字链接入口；**3 分钟轮询不中断** | **必须保留**账户健康红绿灯（余额/额度是高频关注，色点+tooltip 足够）；余额大字、进度条、套餐名牺牲（hover 气泡找回）；充值按钮降级为气泡内链接 |

取舍总原则：
- **保留判断标准** = 收缩态下是否仍需「一眼可得」或「一键可达」。高频操作（新会话/切换会话/菜单导航）一键可达；健康信号（额度红绿灯）一眼可得。
- **牺牲判断标准** = 有低成本找回路径（tooltip、hover 气泡、展开）。文字标签、时间戳、明细数据全部有找回路径，故可牺牲。

### 2.3 展开恢复原貌（结构性保证）

| 维度 | 保证方式 |
|---|---|
| 布局结构 | rail 与展开内容**共存于同一 sidebar DOM**（rail 是内容容器的兄弟层，靠 `data-sidebar-collapsed` 属性切换显隐），展开时 rail 隐藏、原内容恢复显示——零重建 |
| 滚动位置 | 收缩采用轨道收窄 + `overflow: hidden` + `visibility: hidden`（**不用 display:none、不卸载组件**），工作区列表 scrollTop 天然保留 |
| 选中高亮 | DOM 不变，当前选中工作区高亮自然保留 |
| 账户卡数据 | FooterAccountCard 组件**不卸载**：轮询计时器持续运行，`donnie.*` localStorage 快照持续刷新，展开后数据即刻一致，零重新加载。双保险：即使某次实现被迫卸载（如原生结构限制），组件挂载时本就从 localStorage 快照秒回，无白屏 |
| 宽度 preference | 若原生 sidebar 支持拖宽 preference（实现时确认），collapse 只改「是否收缩」布尔，不触碰宽度值，展开恢复用户拖过的宽度；若原生无拖宽，则本次也不引入，展开恢复固定原生宽度 |

## 三、交互

| 动作 | 行为 |
|---|---|
| 头部「«」收缩按钮 | 展开态 → rail；grid 轨道 `240 → 44` 过渡动画 160ms ease-out，内容容器同步淡出（opacity 120ms） |
| rail 顶部「›」展开按钮 | rail → 展开态；反向动画，恢复原宽度/滚动/高亮 |
| 快捷键 `Ctrl+B` | 切换收缩/展开（VS Code 惯例；实现时确认与宿主既有快捷键无冲突，冲突则改 `Ctrl+\`） |
| hover rail 元素 | 原生 tooltip（title 属性起步，若宿主有统一 tooltip 组件则用它）显示名称/会话标题+时间戳 |
| hover 账户色点 | 250ms 延迟浮出余额气泡（`position: absolute` 挂在账户卡锚点上，右缘对齐 rail 右侧 8px），移出即收 |
| `prefers-reduced-motion` | 跳过宽度/透明度动画，直接切换 |
| 明暗主题 | rail、气泡、色点全部走 `--dsw-alias-*`；红绿灯用 `USAGE_STEPS` 系统色（与账户卡进度条同源，明暗均保证可读） |

### 与 SIDEBAR_AUTO_COLLAPSE 的冲突处理

优先级规则：**手动 rail > 自动收起 > 展开常态**。

1. 手动收缩（rail）态：窗口再窄也**保持 rail**（44px 已极窄，不参与 squeeze）；`SIDEBAR_AUTO_COLLAPSE` 的抽屉化让位，不触发。
2. 展开态且窗口不足：维持原生 `SIDEBAR_AUTO_COLLAPSE` 行为不变（抽屉化）。
3. 抽屉态下用户手动点收缩：退出抽屉、进入 rail；窗口恢复足够宽度后回到 rail（不自动展开，尊重手动意图）。
4. 实现时在原生 auto-collapse 判定处加一个短路：`if (manualCollapsed) return`（具体挂点在实现第一步定位 sidebar chrome 时确认）。

## 四、实现面：两条路线对比与推荐

### 方案 A：插件注入（client.js 注入 CSS + toggle 按钮）——轻

- 做法：client.js 追加 `<style id="donnie-sidebar-collapse-style">`，用选择器把 sidebar 内容容器压到 44px / 隐藏，注入一个 toggle 按钮浮层，靠负 margin / width hack 释放空间。
- 优点：零原生改动，只改 `donnie-plugin/client.js` 一个文件；升级不碎。
- 缺点：**原生 sidebar 是黑盒，选择器脆弱**；无法正确接入 `SIDEBAR_AUTO_COLLAPSE` 状态机（会打架）；grid 轨道改不动，只能 hack，center 让位不干净；账户卡 rail 化要靠 DOM 改写而非组件分支，脏。
- 结论：**不推荐作为主路线**，只在「定位原生 sidebar chrome 失败/被升级阻断」时作为降级逃生口。

### 方案 B：tier1 覆盖原生 sidebar chrome——正

- 做法：定位宿主安装包内 sidebar chrome 组件与 `ui-layout` 状态机，覆盖进 `overrides-tier1/packages/client/`，原生结构上加 collapsed 布尔与 rail 渲染分支。
- 优点：接入原生 layout store 与 auto-collapse 状态机，grid 轨道干净收窄；账户卡/菜单可走组件分支而非 DOM hack；与 02 号（同样走原生覆盖）路线一致。
- 缺点：依赖宿主包结构，升级时需 diff 合并（与 02 号同等级风险）。
- 插件侧仍需小幅配合：`client.js` 中 DonutMark/账户卡在 rail 态的紧凑渲染（色点、hover 气泡）由插件组件自身支持（组件内按 collapsed 上下文或容器属性分支），品牌 slot 组件不动结构。

**推荐：B 为主，A 的一部分（品牌 rail 渲染、红绿灯色点/气泡组件）收编进 client.js。**

### 按文件改动清单（方案 B，实现顺序）

| 步骤 | 文件 | 改动 |
|---|---|---|
| 0 | 宿主安装包（只读定位） | 定位原生 sidebar chrome 组件、`createLayoutStore`（ui-layout/stores.ts）、`SIDEBAR_AUTO_COLLAPSE` 判定处；确认原生是否已有拖宽 preference |
| 1 | `overrides-tier1/packages/client/<sidebar 包>/src/*`（定位后确定确切路径） | sidebar chrome 组件：新增 collapsed 分支渲染 rail（新会话图标、5 菜单图标、会话圆点列、账户紧凑位）；头部加「«」收缩按钮；tooltip |
| 2 | `ui-layout/stores.ts`（覆盖） | `createLayoutStore` 新增 `sidebarCollapsedRail` 布尔 + `setSidebarCollapsed(bool)`；auto-collapse 判定短路 `manualCollapsed` |
| 3 | `ui-layout/AppFrame.module.css`（覆盖） | `.sidebarCol[data-sidebar-collapsed]` 轨道 `44px`；内容容器 `overflow:hidden; visibility:hidden`；rail 层样式；过渡动画 + reduced-motion |
| 4 | `donnie-plugin/client.js` | DonutMark 支持 24px rail 尺寸（已支持传参，微调即可）；FooterAccountCard 增加 rail 紧凑渲染分支（头像+色点+hover 气泡，复用 USAGE_STEPS）；快捷键 Ctrl+B 监听 |
| 5 | tier1 测试 | sidebar 包与 ui-layout 单测同步（02 号先例：门禁 build 全过） |

## 五、状态存储

- 运行时：layout store 新增 `sidebarCollapsedRail: boolean`（与 02 号 `collapsedTab` 同模式：呈现态字段，不改求解逻辑）。
- 持久化：localStorage 键 **`donnie.sidebar.collapsed`**（`'0'`/`'1'`，与既有 `donnie.*` 命名体系一致；由 store 写入、启动时读回；读写都套 safeSet/safeGet 兜底）。
- 初始态：键缺失 → `'0'`（展开），**首次使用不改变现状**。

## 六、兼容性

1. **与 02 号（rightbar 收缩）叠加**：两轨道独立裁决。右侧收缩 tab 是 overlay（轨道 0），左侧 rail 是轨道成员（44px）。二者同时收缩时 grid 为 `44 | 1fr | 0`，center 获得最大空间；互不感知、互不依赖，无联合状态。
2. **02 号的「收缩态永不触发 sidebar 自动收起」规则**继续成立；本设计再补一条对称规则：**rail 态永不触发抽屉化**（§三优先级规则）。
3. **0.4.x 升级**：合并点 = sidebar chrome 组件、stores.ts（加字段）、AppFrame.module.css（加轨道规则）、client.js（rail 分支）。风险评级：**中**（与 02 号同级；碰 sidebar chrome，但不改 layout 求解逻辑）。
4. **插件注入的品牌位**：slots 机制不变；rail 态只是让已注入组件走紧凑分支，slot 协议零改动。

## 七、验收标准

1. 点头部「«」→ sidebar 收为 44px rail，center 横向空间显著释放；点「›」或 Ctrl+B → 完全恢复收缩前原貌
2. 展开恢复逐项核对：工作区列表滚动位置不变；当前选中工作区高亮不变；账户卡数据无重新加载（无 loading 闪烁、余额数值连续）
3. 收缩态各区块呈现符合 §2.2 表：DonutMark、＋、5 菜单图标（当前项高亮）、会话圆点列（当前项高亮环）、头像+红绿灯色点
4. hover 会话圆点显示标题+时间戳；hover 账户色点显示余额气泡（含余额/近24h消耗/预计可用/套餐/进度条/充值与进入平台入口）
5. 手动 rail 态下拖窄窗口，sidebar 不被抽屉化（auto-collapse 让位）
6. `donnie.sidebar.collapsed` 持久化：重启应用后保持上次收缩态；键缺失时默认展开
7. 与 02 号叠加：两侧同时收缩时 grid 为 `44|1fr|0`，无布局异常
8. 明暗主题下 rail、tooltip、气泡、色点全部可读；`prefers-reduced-motion` 下无动画
9. 门禁 build 全过（sidebar 包与 ui-layout 单测同步）

## 八、实现定位结论（app.asar 只读探查已查证，v2）

### 8.1 宿主安装与包结构

- 宿主：`%LOCALAPPDATA%\Programs\Donnie\`，主程序 `resources\app.asar`（备份先例：`app.asar.bak-*`）。
- 原生 UI **不是单一大 bundle**，而是按包拆分、经 `window.__ModuleLoader__.load({id, factory})` 加载（与 donnie 插件同一模块系统），位于 asar 内 `dsh/node_modules/@deepseek-ai/<pkg>/lib/client.js`：
  | 包 | 角色 | 体量 |
  |---|---|---|
  | `dsh-client-ui-layout` | AppFrame 三列 grid、layout store、快捷键、grid CSS（内联 `VUqJ5W_*`） | 38KB |
  | `dsh-client-ui-sidebar` | **左侧 sidebar chrome**（本文主对象） | 53KB |
  | `dsh-client-ui-workspace` | 「工作区」分区（浏览器） | 284KB |
  | `dsh-client-ui-sidebar-right` | 右侧栏 | 228KB |
- 插件已部署在 asar 内：`dsh/node_modules/@donnie/brand/client.js`（69KB，v0.8）。
- 探查工具先例：`probe-asar.js` / `_extract-main.js` / `repack-asar*.js` / `repack-bootflow.js`（含 integrity 重算）；本次新增只读探针 `_probe-sidebar*.js`（工作区根，探查产物在 `_sidebar-probe/`）。

### 8.2 原生收缩机制盘点（关键推翻）

| 03 号 v1 前提 | 探查结论 |
|---|---|
| 原生无手动收缩，需新增 `sidebarCollapsedRail` 字段 | **已存在**：`layoutInfo.sidebar === 0` 即收缩；`toggleSidebar()` 在 `sidebar=0 ↔ 280` 间切换；桌面 rail 宽 `collapsedWidth = 56px`（drawer/darwin/标题栏态为 0） |
| Ctrl+B 需自实现 | **原生已绑定**：shortcut `sidebar.left.toggle`，desktop 全平台 `KeyB + primary`（web 为 `+alt`） |
| 收缩按钮位置需设计 | **原生已有**：sidebar 顶部 `topStrip` 的 toggle 按钮（rail 态 hover 显示面板图标），展开态顶部条内 |
| 工作区收缩为头像圆点列（v1 设计） | **原生 rail 态整列牺牲会话列表**，只留 2 个 36px rail 入口：搜索（点击经 `expandSidebar()` 回调自动展开并聚焦搜索）、新建工作区。会话找回路径 = 展开或 rail 搜索 |
| 账户卡 rail 化需插件自建 | 半对：slot 协议**已**传 `renderSlot("sidebar.footer.action", { wide })`，但插件 FooterAccountCard（v0.8）**忽略 props**，rail 下照常渲染全宽卡 → **这是当前收缩体验的唯一真实断点，即本次实现核心** |
| 品牌位 rail 化需改 | 不需要：slot 传 `{size: 24}`，DonutMark 已支持 size 传参；BrandName 由原生 CSS 在 rail 态收纳（`.collapsed .logoRow{height:36px; overflow:visible}` + brand 容器 min-width:0） |
| SIDEBAR_AUTO_COLLAPSE 优先级需新规则 | 原生语义已覆盖：`<1024px` 走 `narrowExpanded` 抽屉逻辑，`≥1024px` 手动 toggle 直改 `sidebar=0`；两套逻辑互不覆盖（1024 边界切换时 narrowExpanded 重置） |
| 需 tier1 覆盖 sidebar chrome / store / AppFrame.module.css | **核心功能零原生改动**。tier1 覆盖仅在未来需要改原生行为时才引入 |

### 8.3 原生 rail 态内容清单（实测产物）

- 品牌：DonutMark(24)（slot `sidebar.brand.mark`），文字收纳
- 新会话：36px 图标钮（rail 态 `aria-label`「新会话」，windows 标题栏态会移到标题栏 `left:48px`）
- 面板菜单 ×5：36px 图标钮竖排（`sidebar.panellist` slot 提供图标），gap 12px；`railIn` 入场动画（translateX 49px→0, 150ms）
- 工作区：搜索钮 + 新建钮（点击展开 sidebar 并继续原操作）；`prefers-reduced-motion` 全链路静止
- 底部：`sidebar.footer.action`（wide=false，**当前由全宽账户卡占位 = 断点**）+ `sidebar.settings`
- 展开恢复：同 DOM 切换 `.collapsed` class（无卸载），滚动位置天然保留；⚠ 原生契约：**关闭会忘记拖宽，重开恢复 280 默认**（store 注释明示，拖宽 clamp 264–420）

### 8.4 探查发现的技术约束

1. **hover 气泡必须 portal**：AppFrame `.sidebarCol{overflow:hidden}`，rail 内绝对定位气泡会被裁切。插件紧凑态气泡需 `ReactDOM.createPortal` 到 `document.body`（或挂 `shell.overlay` slot），锚点用按钮 `getBoundingClientRect()` 定位。
2. **收缩态不持久化**：`createLayoutStore` init 无 localStorage 读取，重启回到展开态（上游契约）。如需持久化见 §九 T3 取舍。
3. **`_sidebar-probe/` 三个 client.js 是只读探查快照**，供实现时对照，不得直接改宿主文件。

## 九、实现任务清单（v2，按依赖顺序）

### T1（P0）插件 FooterAccountCard rail 紧凑分支 —— 唯一功能代码改动

**文件：`donnie-shell\donnie-plugin\client.js`**（v0.8 → v0.9）

改动点（精确锚点）：
1. `FooterAccountCard()`（L433）→ `FooterAccountCard(props)`，读 slot 注入的 `props.wide`（原生传 `{ wide: boolean }`）
2. `!user` 时仍 `return null`（未登录不渲染，rail 态同样）
3. `wide === false` 走新紧凑渲染：
   - 容器：36px 高度对齐 rail（对齐原生 `.iconButton` 36px 规格与 hover 背景 `--dsw-alias-interactive-bg-hover`）
   - 内容：24px 头像（`donnie.avatar`，失败兜底 DonutMark 24）+ 右下 8px 用量色点（复用 `usageLevel(quotaUsed/quotaTotal*100).c1` 五档配色；`quotaTotal` 缺失时显示中性灰点 `--dsw-alias-border-l2`）
   - hover 气泡：**portal 到 `document.body`**（§8.4-1），250ms 延迟浮出，定位 = 按钮 rect 右侧 8px、垂直对齐；内容复用现有行结构（余额 fmtMoney / 近24h消耗 / 预计可用 hours / 套餐 / 额度进度条 USAGE_STEPS 渐变）+「充值」「进入平台」文字链接（openPlatform 逻辑 L473-478 原样复用）
   - `storage` / `donnie:auth-changed` 同步监听（L436-441）不变，**轮询数据链路零改动**
4. `wide !== false`（含 undefined）保持现有全宽卡渲染，展开态像素级不变

### T2（P0）部署 + 全链路收缩验证

**推荐两步走：**
- **快验（asar 手术，先例 `repack-bootflow.js` / `deploy-bootflow-fix.ps1`）**：停应用 → 备份 app.asar → 仅替换 asar 内 `dsh/node_modules/@donnie/brand/client.js` 单文件 → integrity 重算 → 重启。改造成 `tools/repack-sidebar.js` + `deploy-sidebar.ps1`（可大量复制 bootflow 版逻辑）
- **收编（发版路径，走 apply.ps1 tier1 既有流程）**：T1 完成的 client.js 本就经 apply.ps1 Step 2 拷入源码树 `donnie/brand/`，下次 `pnpm build + package:desktop` 自然带上；MANIFEST.md 改动清单补 v0.9 条目

验证清单（对照 §十修订验收）：
- `Ctrl+B` 收起 → 56px rail；再按/点 topStrip toggle → 展开恢复
- rail 内逐项：品牌 DonutMark(24)、新会话图标、5 面板图标、工作区搜索/新建钮（点击自动展开）、**账户紧凑位（头像+色点）**、hover 气泡内容完整且不被裁切
- 展开恢复：滚动位置、选中高亮、账户数据无重载（组件未卸载）
- 明暗主题 + reduced-motion

### T3（P2，可选）收缩态持久化

- 现状：原生重启回展开态（§8.4-2）
- 若要做：改 asar / tier1 的 `dsh-client-ui-layout/lib/client.js`——`createLayoutStore().init` 读 `localStorage['donnie.sidebar.collapsed']`，为 `'1'` 时 `layoutInfo.sidebar: 280 → 0`；`toggleSidebar` 写回。改动面：1 个文件 2 处，但**触碰原生包**，升级合并成本 +1
- **推荐 v1 不做**（跟随原生契约），收集用户反馈后再定；设计保留键名 `donnie.sidebar.collapsed`（'0'/'1'，默认 '0'）

### T4（P1，随验证结论定）rail 态微调

- BrandName 收纳是否穿帮（原生 CSS 已处理，实机确认即可；穿帮则 client.js BrandName 加 collapsed 分支）
- 色点在 `quotaTotal` 缺失 / 未登录 / 代理探测失败（`donnie.money` 为 null）三态的呈现
- 气泡在窗口边缘的翻转定位（贴底时向上弹出）

**依赖顺序**：T1 → T2 → T4；T3 独立可选。**无任何 tier1/tier2 原生覆盖**（v1 §四的 sidebar chrome/stores.ts/AppFrame.module.css 覆盖全部取消）。

## 十、验收标准（v2 修订）

1. `Ctrl+B` 或 topStrip toggle → 收为 56px rail；再操作 → 恢复原貌（原生链路，零新增实现）
2. rail 态账户位 = 头像 + 用量色点（五档配色与展开态进度条一致）；hover 气泡完整显示余额/近24h消耗/预计可用/套餐/进度条/充值与进入平台入口，**不被 sidebarCol 裁切**
3. 展开态账户卡渲染与 v0.8 像素级一致（回归底线）
4. 展开恢复逐项：工作区列表滚动位置不变、选中高亮不变、账户卡无重载闪烁
5. rail 态工作区搜索/新建钮点击自动展开并继续操作（原生 expandSidebar 链路）
6. 窗口 `<1024px` 抽屉化行为不受本次改动影响（原生 narrowExpanded 语义）
7. 明暗主题 + `prefers-reduced-motion` 全部可读/静止
8. asar 手术后应用可正常启动、登录链路无回归（integrity 重算正确）；发版路径门禁 build 全过
9. （若执行 T3）`donnie.sidebar.collapsed` 持久化生效且键缺失默认展开

## 十一、置顶会话 rail 图标（v3 增量）

> 需求：置顶的对话在收缩 rail 中以图标出现，从上到下按 7 种不同颜色表现，点击可切换，hover 显示标题。本轮只设计不改代码。

### 11.1 数据源结论（探查已查证）

置顶是**会话级、宿主持久化**的状态，UI 层只做排序消费：

| 项 | 结论 |
|---|---|
| pin 数据 | `ctx.get("uiWorkspace").workspaces.list.getSnapshot()` → `{ items, pinnedSessionIds, archivedSessionIds, phase }`；`pinnedSessionIds: string[]` 是权威列表（宿主 `workspaces.pinSession/unpinSession` API 持久化，UI 快照仅镜像） |
| 订阅 | `workspaces.list.subscribe(listener)`（原生先例：ui-workspace L1605）；pin 变更即时推送 |
| 会话标题 | `ctx.get("uiWorkspace").sessions.list.getSnapshot()` → `{ byId: { id: { id, title, blank, retainedBy, … } }, ids }`；标题取 `session.title?.trim()`（blank 会话标题为空，跳过显示） |
| 当前会话 | `sessions.list` 快照中 `retainedBy.mainView > 0` 的那条（原生 mainSessionId 判定法） |
| 打开会话 | `uiWorkspace.openSession(sessionId)`（原生公开方法，rail 场景可直接调用） |
| pin 顺序 | `pinnedSessionIds` 数组序（宿主写入序）；**颜色按位置分配**（第 i 个 pinned 用第 i 档色），不引入任何新存储 |
| ⚠ 勿混淆 | SidebarRoot 的 `setPinned/unpinned` 是**面板 pin**（菜单项固定），与会话置顶（`pinnedSessionIds`）完全无关 |

服务访问合规性：`ctx.get("uiWorkspace")` 是原生标准用法（sidebar bundle 自身 L828 即如此）；donnie 插件需在 `ctx.slots.inject` 调用处的 `inject: ['slots']`（client.js L724）扩为 `['slots', 'uiWorkspace', 'layout']`。

### 11.2 渲染点裁决（三路线对比）

| 路线 | 做法 | 优点 | 缺点 | 裁决 |
|---|---|---|---|---|
| A：asar 手术改 `dsh-client-ui-workspace` rail 分支 | 在 `WorkspaceBrowser` 的 `!wide` 分支（listArea）加置顶图标渲染 | 位置最正（regionArea 内、紧随面板图标） | 编辑 284KB 编译产物；升级合并成本最高；改动原生包 | ❌ 弃 |
| C：MutationObserver 往 regionArea 注 DOM | 插件 observer 定位 `.regionArea` 追加兄弟节点 | 不碰原生 | 目标容器是 React 管理的父节点，unmount/reconcile 可能 removeChild 崩溃；样式与主题变量易漂移 | ❌ 弃 |
| **B：注册 `sidebar.footer.action`（list 插槽第二实体）** | 插件再 register 一个 `id: 'donnie-pinned-rail'` 实体，`wide===false` 时渲染竖排图标列，`wide===true` 时 `return null` | **list 插槽允许多实体**（§8 探查：contract `kind:"list"`）；纯 React 组件、与 T1 账户卡同一渲染层、复用同一 portal 气泡机制；零原生改动；展开态自动消失 | 位置在 rail **底部**（工作区搜索/新建钮之下、账户卡之上），不是 regionArea 顶部 | ✅ **推荐** |

位置取舍说明：B 路线置顶列出现在 rail 中下部。若用户坚持「紧跟面板图标之下」（regionArea 顶部），只有路线 A 可达，升级成本显著——建议先用 B 上线收集反馈，不满意再评估 A。

### 11.3 7 色方案（从上到下）

主题内**没有** 7 个现成语义色变量（探查盘点：`--dsw-alias-state-*` 仅有 business/error/success/brand 可用，不足 7）。沿用 T1 账户卡 `USAGE_STEPS` 的先例：**Apple 系统色固定值**，该色系已在明暗主题下验证可读。色点/色块面积小（18px），对暗背景取亮色、亮背景取饱和色，两主题通用：

| 序 | 色 | HEX（同 USAGE_STEPS 色系） | 备注 |
|---|---|---|---|
| 1 | 蓝 | `#0a84ff` | 与 USAGE_STEPS 蓝 同源 |
| 2 | 绿 | `#34c759` | 与 USAGE_STEPS 绿 同源 |
| 3 | 青 | `#64d2ff` | 新增（Apple systemTeal） |
| 4 | 黄 | `#ffcc00` | 与 USAGE_STEPS 黄 同源 |
| 5 | 紫 | `#bf5af2` | 新增（Apple systemPurple） |
| 6 | 橙 | `#ff9500` | 与 USAGE_STEPS 橙 同源 |
| 7 | 红 | `#ff3b30` | 与 USAGE_STEPS 红 同源 |

**冗余编码（色盲友好，硬性要求）**：颜色仅是第 2 通道——
1. **位置序**：从上到下固定 7 色序，用户的记忆锚点是顺序不是色相；
2. **首字 monogram**：图标为 18px 圆角色块 + 会话标题首字符（白字，黄/青底用深字 `#3A2A1E` 系保证对比度）；标题为空/blank 会话降级为纯色点；
3. **hover 气泡**：完整标题 + 所在工作区名。

>7 个置顶：只显示前 7 个（pinnedSessionIds 数组序），尾部追加第 8 个中性「⋯」钮（`--dsw-alias-label-secondary` 着色），点击 `ctx.layout.toggleSidebar()` 展开侧边栏让用户在完整列表操作。

### 11.4 交互表

| 动作 | 行为 |
|---|---|
| 点击彩色图标 | `uiWorkspace.openSession(sessionId)` **直接切换会话，不展开侧边栏**（rail 常驻的意义就是少一步）；当前会话若在 rail 中被切换走，高亮环随 `mainView` 变化移动 |
| hover 图标 | 复用 T1 账户卡气泡机制：**portal 到 `document.body`**（sidebarCol `overflow:hidden` 裁切约束不变），250ms 延迟，定位 = 图标 rect 右侧 8px；内容 = 完整标题 + 工作区名 |
| 当前会话 | 该图标外圈 2px `--dsw-alias-brand-primary` 高亮环 + `aria-current="true"`；标题气泡内亦标注「当前」 |
| 长按/右键 | v1 不做（取消置顶走展开态列表的原生菜单）；预留 |
| 置顶列表为空 | 组件渲染 null（rail 无痕迹） |
| reduced-motion | 无入场动画 |
| 数据刷新 | `workspaces.list.subscribe` + `sessions.list.subscribe` 双订阅（标题改/置顶改/当前会话变都即时刷新），卸载时退订 |

### 11.5 实现清单（文件级，接续 §九 T1 之后的 v3 任务）

| 任务 | 文件 | 改动 |
|---|---|---|
| T5（P0） | `donnie-shell\donnie-plugin\client.js` | ① `inject: ['slots']` → `['slots', 'uiWorkspace', 'layout']`（L724）② 新组件 `RailPinnedSessions`：双 store 订阅 + 7 色表（§11.3）+ monogram 图标 + portal 气泡（复用 T1 气泡组件/样式）+ 当前会话高亮环 ③ `ctx.slots.inject('sidebar.footer.action', …)` 处**先注册** `id:'donnie-pinned-rail'` 实体（list 序在前，渲染于账户卡上方），账户卡注册保持不变 ④ props `wide===true` 时 `return null`（展开态零痕迹） |
| T6（P0） | `tools/repack-sidebar.js`（复用 T2 手术脚本） | 部署 v3 client.js 到 asar `dsh/node_modules/@donnie/brand/client.js` + integrity 重算（流程同 T2，无新增文件类型） |
| T7（P1） | 实机微调 | monogram 对比度实测（暗主题黄/青底）、8+ 置顶「⋯」展开链路、气泡贴底翻转（同 T4） |

依赖：T5 → T6 → T7。**无任何原生文件改动**（v3 与 v2 同构：全部收敛在插件单文件 + 手术脚本）。

### 11.6 验收标准（v3）

1. 置顶 ≥1 个会话后收缩 rail：底部账户卡上方出现竖排彩色图标列，从上到下呈 §11.3 的 7 色序；置顶 0 个时 rail 无任何痕迹
2. 图标 = 色块 + 标题首字符；hover 浮出标题+工作区名气泡且不被裁切；点击直接切换到该会话且不展开侧边栏
3. 当前会话的图标有高亮环；在 rail 点击其它置顶会话后高亮环正确移动
4. 展开 sidebar：彩色图标列消失，账户卡与其余布局与 v2 完全一致（零回归）
5. 置顶/取消置顶（在展开态操作）后 rail 图标列即时增减，无需重启
6. >7 个置顶只显 7 个 + 「⋯」钮，点击展开侧边栏
7. 明暗主题下 7 色与 monogram 文字均可读；reduced-motion 无动画
8. asar 手术后启动/登录/会话切换无回归（同 v2 第 8 条）
