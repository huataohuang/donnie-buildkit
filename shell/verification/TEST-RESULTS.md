# 分发目录复跑测试结果

- 执行目录：`shell/`
- 执行日期：2026-12-30（H1 `hero-badge-base-version` 补丁纳入：2026-12-31）
- 运行环境：Windows，Node.js（本机当前版本），`LOCALAPPDATA` 已设置
- 装配方式：逐文件复制（不使用 `fs.cpSync` 递归复制），未修改任何源文件，未触碰实机 `app.asar`

## 1. `node plugin/robustness-unit-test.mjs`

| 项 | 结果 |
|---|---|
| 通过 | **158** |
| 失败 | 0 |
| 退出码 | 0 |
| 关键覆盖 | `@donnie/brand` client.js v0.17（hero 55px + `donnieHeroBounce`、系统 reduced-motion 关闭下仍生效、`donnie.hero.motion=off` 显式开关、useEffect/storage 跨标签同步、rail 紧凑态、置顶会话彩色图标列、Ctrl+B 引导气泡等） |

结论：**158 passed, 0 failed**。

## 2. `node --test kit/tests/*.test.mjs`

| 测试文件 | 通过 | 失败 | 跳过 |
|---|---:|---:|---:|
| `kit/tests/anchor.test.mjs` | 19 | 0 | 0 |
| `kit/tests/engine.test.mjs` | 8 | 0 | 0 |
| `kit/tests/manifest.test.mjs` | 9 | 0 | 0 |
| `kit/tests/precheck.test.mjs` | 9 | 0 | 0 |
| **合计** | **45** | **0** | **0** |

- 退出码 0；无失败、无跳过。
- `kit/tests/engine.test.mjs` 的 3 条硬验收测试依赖外部基线文件（未随分发目录复制，测试内以绝对路径读取）：
  - `app.asar.sidebar-v13`（V13，期望 SHA256 `db6d6724…f085`，输出对齐 `app.asar.badge-h1` `34cef3e7…87b5a`）
  - `%LOCALAPPDATA%\Programs\Donnie\resources\app.asar.bak-<ts>`（ORIG，原始基线全量迁移）
  - 本次两者均在位，故 3 条均实际执行并通过（无 skip）；**若将本目录单独分发到其他机器，这 3 条会自动跳过（skip: !ready），其余 42 条不依赖外部 asar**。
- `anchor.test.mjs` 新增 ⑨ 系列 4 条测试覆盖第 16 条补丁 `hero-badge-base-version`：CSS/JSX 同步唯一命中、hash 漂移（`u9aQzG`→`q8XkQ1`）B 级捕获、无 hashProbe 时 C 级反向引用兜底、双命中拒绝与幂等；并断言 JS 字符串内 `font-family:\"Segoe Script\"` 保留反斜杠转义（QA Round 1 回归防线）。
- 硬验收目标 SHA 常量由旧 `d750b3e82019d23d76c5269949f033e8a4f3ca4badd37aa2b3c6873b627d4f42`（v17）更新为 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`（含 H1 字标与 JS 转义修复）；相应落地补丁数期望由 1/14 更新为 2/15（新增补丁在 V13 与 ORIG 上同样生效）。
- 测试仅在系统临时目录写旁路产物，未在 `kit/` 下生成 `reports/`。

## 3. client.js 一致性校验

| 路径 | SHA256 |
|---|---|
| `../donnie-shell/donnie-plugin/client.js`（源） | `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc` |
| `plugin/client.js` | `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc` |
| `kit/plugin/client.js` | `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc` |

三处完全一致。另注：`Donnie-迁移包-20261107/donnie-release-kit/donnie-plugin/client.js` 为 2026-11-07 历史旧版（`18de0a7d…d49`），未纳入本分发目录。

## 4. H1 hero 字标补丁（第 16 条）

- 补丁 ID：`hero-badge-base-version`（`kit/manifest/patches.json`、`kit/kit.json`、`kit/manifest/anchors/hero-badge.json`）
- 目标条目：`dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js`（940306 B → 940073 B，`node --check` 通过）
- 变更：仅 hero 位 `for base` 双 span 字标 → `Base Version` 单串（`"Segoe Script"` Bold 12.5px / 16px / `letter-spacing:0` / `var(--dsw-alias-state-error-primary)` / `border-bottom:.5px` + `padding-bottom:3px` + `padding-right:2.2px` + `margin-right:-2.2px` / `transform:translateY(.8px)`，保留 `aria-hidden: "true"`；JS 字符串内引号写作 `\"Segoe Script\"` 保持语法合法）
- 旁路产物：`app.asar.badge-h1`，SHA256 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`（226438379 B）
- 逐条目 diff：恰 1 项；23360 条目总数不变；1567 unpacked 节点逐字节一致；selfCheck 6/6 与 verify 24/24 全过；未部署、未触碰实机 `app.asar`。

## 5. 全量校验

`verification/checksums.sha256` 覆盖目录内除自身外的全部 172 文件，逐行格式 `<SHA256>  <相对路径>`（GNU `sha256sum -c` 兼容，POSIX 相对路径、按路径排序），可直接执行 `sha256sum -c verification/checksums.sha256` 校验。生成顺序：先完成所有文件写入与测试复跑，再生成校验清单。
