# 设计 02 · 控制面板收缩模式

> 用户需求：控制面板（设置面板）可以收缩，收起后不阻挡左侧面板空间。
> 状态：**先设计**（本轮只出设计，不动代码）。批准后实现。

## 一、现状诊断（已查证源码）

布局框架 `ui-layout/AppFrame.tsx` 是三列 grid：`sidebar | center | rightbar`。

关键机制（原文注释）：
> The right column is a track, not a box: its occupant draws its panel anchored to the frame's right edge at the resolved normal width, and **the track only decides whether the centre makes room for it**. The occupant reports shown/track/fullscreen through `ctx.layout`.

即：设置面板作为 rightbar 占用者，有三种呈现态：
| 态 | 表现 | 对左侧影响 |
|---|---|---|
| `track` | 占一列宽，**center 让位**（grid 真的变窄） | 无直接影响，但窗口窄时触发 sidebar 自动收起（`SIDEBAR_AUTO_COLLAPSE`） |
| `fullscreen` | 全屏覆盖 | 覆盖一切 |
| 隐藏 | rightbar 宽 0 | 无 |

**问题**：面板打开 = track 模式 = 窗口变窄时左侧 sidebar 被挤掉/抽屉化——这就是"阻挡左侧面板空间"的体感来源。

## 二、设计方案：收缩态（overlay tab）

### 2.1 三种呈现态扩展为四种

新增「**收缩态**」：面板内容收为右侧边缘的一个竖条 tab（约 40px 宽，只露品牌甜甜圈图标 + 箭头），**grid 轨道宽 0**，面板本体以 overlay 方式悬浮在内容之上（不参与 grid、不挤 center、绝不触发 sidebar 收起）。

```
打开（track）        收缩（overlay tab）       关闭
┌──────────┐┬──────┐   ┌──────────┐┐         ┌──────────┐
│ sidebar  ││ 设置  │   │ sidebar  ││←40px   │ sidebar  │
│          ││ 面板  │   │          ││ 甜甜圈  │          │
│          ││      │   │  center  ││  箭头   │  center  │
└──────────┘┴──────┘   └──────────┘┘         └──────────┘
grid: 240|1fr|360     grid: 240|1fr|0        grid: 240|1fr|0
```

### 2.2 交互

| 动作 | 行为 |
|---|---|
| 面板头部「›」收缩按钮 | track → 收缩态（宽度动画收为 tab，内容淡出） |
| tab 点击 / 「‹」展开 | 收缩态 → track（恢复原宽度 preference） |
| Esc / 点击 center 空白 | 面板完全关闭（现有行为保留） |
| 窗口 resize | 收缩态下 **永不**触发 sidebar 自动收起（track=0 不参与 squeeze） |

### 2.3 实现面（按文件）

**A. 面板 chrome（设置面板头部）**——tier1/tier2 覆盖
- 位置：设置面板壳（`ui-settings-shell` 或 rightbar chrome 组件，实现时定位确切文件）
- 头部加收缩按钮（chevron），调用 `ctx.layout` 的 setRightbarTrack(false)（保持 shown=true）

**B. 收缩 tab（新增组件）**
- 40px 竖条，固定右缘（`position: fixed; right: 0`），上半甜甜圈图标（复用 DonutMark SVG）、下半 chevron
- 点击展开；主题色走 `--dsw-alias-*`

**C. AppFrame.module.css（覆盖，tier1）**
- `.rightbarCol` 在 `data-rightbar-collapsed` + overlay 态下 `position: relative; width: 0`
- tab 元素挂 `data-shell-rightbar-tab`，悬浮层 z-index 低于 modal、高于 content

**D. 状态存储**
- `createLayoutStore`（ui-layout/stores.ts）已有 `rightbarTrack/rightbarShown/rightbarFullscreen`——**零新增状态**，收缩态 = `shown:true, track:false, fullscreen:false` + 一个新布尔 `collapsedTab`（或复用 track=false + 一个"tab 可见"标记）
- 最小实现：`collapsedTab` 作为 store 字段，setRightbarCollapsedTab(bool)

### 2.4 与 0.4.x 升级的兼容性

- `AppFrame.tsx` 在 0.4.1 已重构（packaging 侧变化为主，client 侧 layout 机制注释仍在），升级时 diff 确认 `rightbarTrack` 语义未变
- 合并点：`stores.ts`（加字段）、面板 chrome 组件（加按钮）、`AppFrame.module.css`（加 overlay 规则）
- 风险评级：**中**（碰 layout 状态机，但不改求解逻辑，只加一个呈现态）

### 2.5 备选方案（更简单但体验弱）

纯 CSS 方案：面板打开时给 `data-settings-collapsed` 属性，grid 模板切换为 `sidebar | 1fr | 0`，面板 `position: fixed` 悬浮。**不推荐**——绕过了 `ctx.layout` 状态机，面板宽度 preference、拖拽手柄、fullscreen 语义全部失配，后续升级必炸。

### 2.6 验收标准

1. 设置面板打开 → 点收缩 → 收为 40px tab，左侧 sidebar 与 center 宽度**零变化**
2. 收缩态下拖动窗口宽度，sidebar 不自动收起
3. tab 点击恢复原宽度（记住用户拖过的宽度 preference）
4. Esc 关闭面板，tab 一并消失
5. 明暗主题下 tab 可读
6. 门禁 build 全过（ui-layout / ui-settings-shell 相关单测同步）
