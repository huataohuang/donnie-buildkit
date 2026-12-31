# 设计 01 · 开机动画：Donnie 甜甜圈 + Donnie

> 用户需求：harness 首页开屏的鲸鱼动画 → Donnie 图标动画 + "Donnie"。
> 状态：**先设计**（本轮只出设计，不动代码）。批准后实现为 tier1 整文件覆盖。

## 一、现状诊断（已查证源码）

| 位置 | 现状 | 证据 |
|---|---|---|
| `EmptyHero.tsx` 的 hero 品牌位 | **已经是甜甜圈**（插件 slot 注册 `conversation.hero.brand.mark` → DonutMark，34px 静态） | donnie-plugin/client.js L714-715 |
| 首页大鲸鱼 | 来自上游 `ui-brand-official` 的 home whale frame 层 + `HeroFish` 组件（34px，hover 触发 SMIL 游动变形） | EmptyHero.tsx L100-125 |
| 标题文案 | zh：`甜一点，强很多！`（已是 donnie 语境） | locales.ts L78 |
| 甜甜圈动画 | 仅存在于聊天气泡"运行中"状态（RunningDonut，CSS spin） | ui-chat/RunningDonut.tsx |

**结论**：小品牌位已替换，缺的是**开屏主视觉**——大号动画甜甜圈 + Donnie 字标。现在的开屏是"小静态甜甜圈 + 文案"，没有动画、没有品牌大字。

## 二、设计方案

### 2.1 视觉构成（自上而下）

```
        ╭─────────────╮
        │  ●  ●       │   ← 动画甜甜圈（96px，奶油底 + 巧克力环 + 彩针 + 笑脸）
        │    ‿ ‿      │      入场：缩放弹跳 + 缓落；静止：轻微呼吸浮动
        ╰─────────────╯
            Donnie                ← 品牌字标（28px 粗体，跟随主题色）
       甜一点，强很多！            ← 保留现有 zh 文案（副标语）
      [示例卡片 ×3]               ← 保留现有卡片流
```

### 2.2 动画规格

| 阶段 | 时长 | 效果 |
|---|---|---|
| 入场 | 0.6s | 甜甜圈从 0.6 缩放弹跳到 1.0（cubic-bezier 弹性曲线），透明度 0→1 |
| 静止 | 3s 循环 | 整体 ±6px 上下浮动（float），或 ±3° 摇摆；**二选一，推荐 float** |
| 运行中 | — | 复用 RunningDonut 的 CSS spin（对话内已有先例） |
| Reduced motion | — | 关闭入场与浮动，仅静态展示（`prefers-reduced-motion`） |

### 2.3 实现方式（tier1 整文件覆盖，零合并风险）

**文件 1**：`packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx`（覆盖）
- 新增 `HeroDonut` 组件：内联 SVG（复用插件 DonutMark 的 path 数据，viewBox 0 0 64 64），尺寸 96，className 挂动画
- `HeroShell` 布局调整：headline 区改为「甜甜圈（居中）→ Donnie 字标 → 副文案」纵向栈，替代原「鱼 + 标题」横排
- 保留 `renderSlot('conversation.hero.brand.mark')` 的 slot 语义（插件注册仍优先生效），fallback 换成 HeroDonut
- 保留工作区 chip、示例卡片、composer 挂载点不变

**文件 2**：`packages/client/ui-conversation/src/client/skeleton/HeroShell.module.css`（覆盖）
- 新增 `.donutStage`（居中容器）、`.donut`（入场 keyframes + float 循环）、`.brandName`（字标样式，字重 700，字距 0.5px）
- 全部颜色走 `var(--dsw-alias-*)` 主题变量，明暗主题自动适配（与插件 client.js 同规则）

**可选增强**：把用户提供的 `智能体logo.png`（1024×1024）抠出甜甜圈主体存为 `donut-hero.png`，用于 SVG 无法覆盖的细节（如彩针渐变）。**默认不启用**——SVG 矢量在任意分辨率下更清晰，且与现有 RunningDonut 视觉一致。

### 2.4 文案

| key | zh | en |
|---|---|---|
| `hero.headline` | 甜一点，强很多！（保留） | Sweet, and so much better（现为 Into the Unknown，需改） |
| 新增 `hero.brandName` | Donnie | Donnie |

字标直接硬编码 "Donnie"（品牌名不随 locale 变，与插件 BrandName 同款处理）。

### 2.5 与 0.4.x 升级的兼容性

- EmptyHero/HeroShell 是**稳定骨架组件**（0.2.2 → 0.4.1 间 ui-conversation 包一直在，但 hero 区可能调整 slot 名）
- 合并点：升级时 diff 新版 EmptyHero.tsx，确认 (a) slot 名 `conversation.hero.brand.mark` 未变，(b) 示例卡片数据结构未变；若变，按新结构重放甜甜圈栈
- 风险评级：**低**（纯展示层，不碰数据流）

### 2.6 验收标准

1. 全新会话首页：居中大甜甜圈（96px），入场弹跳动画，静止浮动循环
2. 标题 "Donnie" 可见，跟随主题色
3. 示例卡片与 composer 行为不变
4. 明暗主题切换无破版
5. `prefers-reduced-motion: reduce` 时静止
6. 门禁 `pnpm run build` 全过（含 ui-conversation 单测——HeroFish 相关测试需同步替换）
