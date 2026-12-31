# 04 · DSH 升级配套 Mod-Kit 设计（donnie-mod-kit v1）

> 作者：架构师 高见远（Bob）· 2026-12-30
> 状态：设计定稿，待工程师实现（任务 #2）
> 上游输入：`MANIFEST.md`、`design/01/02/03`、`tools/repack-sidebar.js` / `repack-sidebar-rail.js` / `patch-bootflow-fixed.js`（改造根目录）、`.workbuddy/memory/2026-12-30.md`（十一轮实测）
>
> **目标**：把 2026-12-30 已完成的全部修订（asar 头部修正、欢迎页 5 补丁 + Apple 风格、rail 显示修复 2 处、@donnie/brand v0.13 整替、图标圆角化[预留]）封装为**声明式、带依赖探测、可对新版 DSH asar 预检**的可复用 kit。核心设计原则：**依赖先行——先探测兼容性，再动字节；每一步有降级，每一步可回滚。**

---

## Part A · 系统设计

### 1. 实现思路（难点与选型）

**核心难点**：
1. **锚点漂移**：现有补丁用精确字节锚点。新版 DSH 构建中 CSS 类名 hash 前缀（`z2y6OW_`）随构建变化、变量改名/格式化会导致精确锚点全部失效。→ 升级为**三级锚点**：精确字节 → hash 感知语义正则 → 结构语义正则（见 §3）。
2. **依赖不可见性**：插件 v0.10-v0.13 的四次实机翻车（workspaceId 键名、displayTitle 字段、HOST_SVC 就绪时序、react-dom/client 子入口）证明：**对宿主服务/插槽形状的假设必须显式声明并逐条探测**，缺失时必须走插件内已有的防御性降级，而不是盲打补丁。→ 依赖声明矩阵（§5）+ 预检（§6）。
3. **asar 陷阱继承**：头部 pickle 四字段布局公式、1567 个 unpacked 条目 offset 仅占位、integrity（SHA256 全文 + 4MB 分块）必须对被改文件重算——全部沉淀为共享库 `asar-lib.mjs`，从 `repack-sidebar.js` 提取，kit 各环节复用，不再复制粘贴。
4. **幂等与可重入**：预检 → 补丁 → 校验可能中途失败重跑；每条补丁声明 `idempotentWith`（新内容签名），命中即跳过。

**技术选型**（沿用已实测工具链，不引新框架）：
- 运行时：纯 Node ≥ 24 ESM（`node --test` 内建单测），零第三方依赖（现状工具链即如此，`original-fs` 缺失时回退 `fs` 的做法保留）。
- asar 操作：自研 `asar-lib.mjs`（从 repack-sidebar.js 提炼：读取侧公式 `数据区起点 = 8 + u32@4`，写入侧 `[0]=4, [4]=8+jsonPadded, [8]=4+jsonPadded, [12]=jsonLen`）。
- 部署：PowerShell 内联备份/替换/SHA256 校验（沿用 deploy-sidebar.ps1 先例；系统执行策略禁止 .ps1 文件时提供内联命令清单）。
- 声明格式：JSON manifest（无 YAML 依赖，可被单测直接 schema 校验）。

**架构模式**：数据驱动流水线（manifest-driven pipeline）。引擎只实现机制（读 asar/匹配锚点/替换/校验），**全部业务知识在 manifest**——未来新增修订（如图标圆角化）只加 manifest 条目 + 资产文件，不改引擎。

### 2. 文件清单（kit 目录树）

```
donnie-shell/mod-kit/
├── kit.json                     # kit 元信息：版本、已验证 DSH 范围、补丁/依赖索引
├── manifest/
│   ├── patches.json             # 补丁清单（声明式，schema 见 §7）
│   ├── dependencies.json        # 依赖声明矩阵（§5 的机器可读版）
│   └── anchors/                 # 锚点组（按补丁目标文件拆分）
│       ├── bootflow.json        # 欢迎页 5 补丁锚点（lib/main.js + welcome.js/css）
│       ├── rail-layout.json     # collapsedWidth 锚点
│       ├── sidebar-css.json     # titlebar collapsed CSS 锚点（hash 感知）
│       └── icon-rounding.json   # 预留（disabled）
├── assets/
│   ├── donnie-logo.png          # 欢迎页 logo（以 renderer/donnie-logo.png 新条目打进 asar）
│   └── icons/                   # 预留：圆角化图标资产
├── plugin/
│   └── client.js                # @donnie/brand 整替版（v0.13+，含版本标记守卫用注释头）
├── engine/
│   ├── asar-lib.mjs             # asar 头/数据区/integrity/自校验库（从 repack-sidebar.js 提取）
│   ├── anchor-engine.mjs        # 三级锚点匹配 + 幂等判定 + 降级策略执行
│   ├── precheck.mjs             # 预检探测器（PASS/WARN/FAIL 报告）
│   ├── apply.mjs                # 补丁应用流水线（CLI 入口）
│   ├── verify.mjs               # 全量自校验（独立可跑）
│   ├── deploy.ps1               # 备份 → 替换 → SHA256 校验（不自动启动）
│   └── rollback.ps1             # 按 bak-<ts> 恢复 + 事后校验
├── reports/                     # 预检/应用/校验报告输出目录（.gitignore 产物）
└── tests/
    ├── fixtures/                # 合成 mini-asar 构造器 + 实机 bundle 摘录快照（冻结文本）
    │   ├── mini-asar.mjs
    │   ├── bundle-excerpts/     # layout/sidebar-css/ui-workspace/main.js 关键片段
    │   └── mutated/             # 漂移变体（hash 改名、变量改名、格式化）
    ├── anchor.test.mjs
    ├── manifest.test.mjs
    ├── precheck.test.mjs
    └── engine.test.mjs          # mini-asar 全流水线端到端
```

### 3. 锚点漂移策略（三级锚点）

每条锚点声明 `tiers: [A, B, C?]`，引擎按序尝试，高级别命中即用低级别结果做证据：

| 级别 | 形式 | 适用 | 示例 |
|---|---|---|---|
| **A 精确** | 原样字符串（现状锚点原样迁入） | 快路径；新版本若未变直接命中 | `'const collapsedWidth = drawer \|\| darwin \|\| windowsTitlebar ? 0 : 56;'` |
| **B hash 感知语义正则** | 先用**稳定兄弟类**捕获当前构建的 class-hash 前缀，再注入到目标规则的正则 | CSS 类名 hash 漂移 | 先 `/\._(\w{4,8})_root\b/` 捕获 `H=z2y6OW`，再用 `new RegExp('\\[data-windows-titlebar\\]\\s*\\._'+H+'_collapsed\\s+\\._'+H+'_panelList\\s*,[\\s\\S]{0,120}?display:\\s*none\\}')` |
| **C 结构语义正则** | 完全忽略 hash/变量名，只匹配语义结构 | B 也失效时的最后防线 | `/\[data-windows-titlebar\]\s*\.(\w+)_collapsed\s+\.\1_panelList[\s\S]{0,200}?display:\s*none\}/`（带反向引用防误吞） |

**JS 逻辑行漂移**（如 `collapsedWidth`）B 级示例：
`/const\s+collapsedWidth\s*=\s*drawer\s*\|\|\s*darwin\s*\|\|\s*windowsTitlebar\s*\?\s*0\s*:\s*56\s*;/` —— 变量改名则失败，属预期（见降级）。

**命中数约束**（沿用 mustReplace 语义）：每级锚点必须**恰好命中 1 次**；0 次降下一级；≥2 次直接按 `onMiss` 处理（多命中说明语义已变化，盲替换危险）。

**降级策略**（每补丁显式声明 `onMiss`，禁止隐式默认）：

| onMiss | 行为 | 适用补丁 |
|---|---|---|
| `abort` | 停止全部安装，输出人工介入指引 | `needsWelcome` 门控反转（核心流程，锚点失效说明 boot 结构大改，必须人工看）；`@donnie/brand/client.js` 目标条目不存在（包结构变化） |
| `warn-skip` | 跳过该补丁、报告 WARN + 人工指引，继续安装其余补丁 | rail 布局/CSS 修复（上游可能已修复；`manual` 字段给出 grep 命令）；welcome.js 吉祥物 src；canary 注入（本就非致命） |
| `degrade` | 功能在运行时由插件防御性降级（插件已有），静态层仅记录 | 依赖矩阵中的运行时项 |

**人工介入指引**（abort / warn-skip 报告必带）：锚点原文、目标文件路径、建议命令（如 `node mod-kit/engine/probe-dump.mjs <asar> <entry>` 解包目标文件 + `grep -n "collapsedWidth" -`）、以及"如何判断上游已自行修复"的判据。

### 4. 数据结构与接口（classDiagram）

```mermaid
classDiagram
    class KitManifest {
        +string kitVersion
        +DshVersionRange[] verifiedDsh
        +load(dir) KitManifest
        +patchIds() string[]
        +dependencies() Dependency[]
    }
    class Dependency {
        +string id
        +DependencyKind kind
        +ProbeSpec probe
        +OnMissing onMissing
        +string appliesTo
    }
    class Patch {
        +string id
        +string target
        +PatchKind kind
        +AnchorGroup[] anchors
        +string onMiss
        +string[] requires
        +VerifyAssertion[] verify
        +string idempotentWith
    }
    class AnchorGroup {
        +AnchorTier[] tiers
        +string find
        +string replace
        +string hashProbeClass
    }
    class AsarImage {
        -Buffer buf
        -HeaderNode header
        +static open(path) AsarImage
        +entryList() FileEntry[]
        +readEntry(path) Buffer
        +writeEntry(path, data) void
        +addEntry(path, data) void
        +rebuildPackedOnly() void
        +recomputeIntegrity(paths) void
        +selfCheck(baseline) CheckResult
    }
    class AnchorEngine {
        +resolve(content, AnchorGroup) AnchorHit
        -tryExact(src, find) Hit
        -tryHashAware(src, group) Hit
        -tryStructural(src, group) Hit
        +isIdempotent(src, patch) bool
    }
    class PrecheckRunner {
        +run(image, KitManifest) PrecheckReport
        -probeStatic(dep, image) ProbeResult
        -detectDshVersion(image) string
    }
    class PatchApplier {
        +apply(image, patches, precheck) ApplyReport
        -applyReplace(patch, file) void
        -applyAppendBlock(patch, file) void
        -applyAddEntry(patch, image) void
    }
    class Verifier {
        +verify(image, patches, baseline) VerifyReport
    }
    KitManifest "1" o-- Patch
    KitManifest "1" o-- Dependency
    Patch "1" *-- "1..n" AnchorGroup
    PrecheckRunner ..> AsarImage : 只读探测
    PrecheckRunner ..> Dependency : 逐条探测
    PatchApplier ..> AsarImage : 写入
    PatchApplier ..> AnchorEngine : 锚点解析
    PatchApplier ..> Patch : requires 已 PASS
    Verifier ..> AsarImage : 全量自校验
```

### 5. 依赖声明矩阵

> 每条 = `dependencies.json` 一项。**探测方法**：`asar-static`（解包前即可做：头部条目存在性 + 内容正则）/ `runtime`（静态不可判，插件已有防御性降级，静态层仅记录声明）。**缺失行为**：`abort`（拒绝安装）/ `warn-skip`（关联补丁跳过）/ `runtime-degrade`（继续安装，功能降级）。

| # | 依赖 id | 类型 | 探测目标 / 证据 | 探测方法 | 缺失行为 | 关联 |
|---|---|---|---|---|---|---|
| D01 | `slot:sidebar.footer.action` | 插槽契约 | `dsh-client-ui-sidebar` bundle 内字符串 `sidebar.footer.action` 且同文件含 `{wide}` 传参形态（正则 `renderSlot\("sidebar\.footer\.action",\s*\{\s*wide`） | asar-static | warn-skip → 账户卡/置顶列不渲染（插件侧已有 null 防御） | P1 |
| D02 | `slot:sidebar.brand.mark` | 插槽契约 | sidebar bundle 含 `sidebar.brand.mark` | asar-static | warn-skip → rail 顶部无甜甜圈（装饰性） | P1 |
| D03 | `slot:shell.overlay` | 插槽契约 | 含 `shell.overlay` 字符串 | asar-static | warn-skip → 登录墙品牌位缺失（插件有降级） | P1 |
| D04 | `svc:uiWorkspace.shape` | 服务形状 | `dsh-client-ui-workspace` bundle 同时含 `workspaceId`、`pinnedSessionIds`、`displayTitle`、`retainedBy`（v0.11 实测的 4 个键名，缺一即形状漂移） | asar-static | warn-skip → 置顶 7 色图标列不渲染 | P1 |
| D05 | `svc:layout.toggleSidebar` | 服务形状 | `dsh-client-ui-layout` bundle 含 `toggleSidebar` | asar-static | runtime-degrade →「⋯」钮失效，图标列仍可用 | P1 |
| D06 | `api:react-dom.root` | React API | asar 条目 `dsh/node_modules/react-dom/client.js`（或 `client/index.js`）存在，且 react-dom 主 bundle 含 `createRoot` | asar-static | warn-skip（提示气泡挂载走 legacy render 兜底；双链均无则气泡静默不出现，插件已封装） | P1 |
| D07 | `api:react-dom.legacy` | React API | react-dom 主 bundle 含 `unmountComponentAtNode` | asar-static | warn-skip（与 D06 组合：两者皆缺 → 引导气泡功能整体缺席，报告明示） | P1 |
| D08 | `store:donnie.*` | 存储键 | 插件自有命名空间，无宿主依赖；预检仅确认 plugin/client.js 自身含 `donnie.` 前缀一致性（防串键） | asar-static（自检） | abort（kit 资产损坏，不该发生） | P1 |
| D09 | `entry:@donnie/brand/client.js` | 包结构 | asar 头部存在 `dsh/node_modules/@donnie/brand/client.js` 且为 packed | asar-static | **abort**（打包结构变化，整替路线不可用，需人工重新探查） | P2 |
| D10 | `entry:welcome.files` | 包结构 | `lib/main.js`、`lib/welcome/welcome.js`、`renderer/welcome.css`、`renderer/welcome.html` 四条目存在 | asar-static | abort（欢迎页补丁全部无法应用） | P2 |
| D11 | `anchor:needsWelcome` | 逻辑锚点 | main.js 含 `function needsWelcome(_authentication)` 且 body 为 `return false`（三级锚点，B 级放宽缩进/参数名：`function\s+needsWelcome\s*\(\s*\w+\s*\)\s*\{\s*return\s+false`） | asar-static | abort（上游可能已改 boot 门控，人工确认后更新锚点） | P2 |
| D12 | `plat:windows-titlebar-collapsed` | 平台行为 | 即 rail-layout 锚点本身（D 矩阵与补丁锚点合一，避免双份维护） | asar-static | warn-skip + 人工 grep 指引（上游可能已修复） | P2 |
| D13 | `plat:SIDEBAR_AUTO_COLLAPSE` | 平台行为 | bundle 含 `SIDEBAR_AUTO_COLLAPSE`（1024 阈值环境变量仍存在，rail 自动收起语义未变） | asar-static | runtime-degrade（仅影响自动收起行为，不影响补丁正确性） | P2 |
| D14 | `dsh:version-range` | 版本 | 解析 asar 内 `dsh/package.json` 的 `version`，落在 `kit.json.verifiedDsh` 区间 | asar-static | 区间外 → **FAIL**（可用 `--force` 降为 WARN，报告必须打印版本与区间） | ALL |
| D15 | `asar:header-formula` | 工具链 | 头部四字段自洽校验：`jsonPadded === (jsonLen+3 & ~3)` 且数据区起点 `8+headerSize` 处 JSON 可解析、条目总数 ≥ 2 万 | asar-static | **abort**（非标准 asar，一切补丁停手） | ALL |
| D16 | `integrity:fuse` | 工具链 | 记录性条目：exe 内嵌 integrity 与 asar 不匹配但 fuse 未生效（历史结论）；kit 对被改文件重算 integrity 后该条恒 PASS | 探测时跳过，apply 后由 verify 覆盖 | — | ALL |

**静态探测与运行时探测的分工**：预检只做 asar-static（不改任何东西、离线可跑）；runtime 探测（服务就绪时序、slot 实际渲染）由插件 v0.13 已有的懒重试/降级逻辑承担（HOST_SVC 500ms 轮询、renderSlot null 防御、mountReactRoot 双链）。kit 的职责是把**已知会翻车的形状假设**全部变成预检报告里的 WARN 证据，让安装者在打补丁前就知道"这个新版 DSH 上哪些功能会降级"。

### 6. 预检脚本设计（precheck.mjs）

CLI：`node mod-kit/engine/precheck.mjs <app.asar路径> [--json] [--force]`
退出码：`0` = 全 PASS/WARN（可打补丁）；`2` = 存在 FAIL（禁止打补丁）；`1` = 脚本自身错误。

```pseudo
function precheck(asarPath, opts):
    report = { asar: asarPath, dshVersion: null, results: [], startedAt: now() }

    image = AsarImage.open(asarPath)                      # 只读打开，不写盘

    # D15 工具链自洽最先（失败即终止，报告无意义）
    if not image.headerSelfCheck(): return fail("D15 asar:header-formula", evidence=四字段值)

    report.dshVersion = image.detectDshVersion()          # 解析 dsh/package.json → D14

    for dep in kitManifest.dependencies():                # D01..D16 逐条
        r = switch dep.probe.method:
            "entry-exists"     → probeEntry(image, dep.probe.path)
            "content-regex"    → probeContent(image, dep.probe.target, dep.probe.patterns)
                                  # 每条 pattern 记录 命中数 + 首个命中的 offset/行号 + 上下文 80B
            "self-check"       → probeKitAssets()             # D08：kit 自身资产完整性
            "version-range"    → probeVersion(report.dshVersion, kit.verifiedDsh)
            "runtime"          → {level:"DECLARED", note:"运行时降级由 plugin 承担"}
        r.requires = dep.appliesTo                            # 关联补丁 id
        report.results.push(r)

    # 汇总：每条补丁的可行性 = 其 requires 中最差级别
    for patch in kitManifest.patches():
        worst = worstLevel(patch.requires ∪ patch 自身锚点预命中结果)
        report.patchPlan[patch.id] = { will: worst=="FAIL" ? "blocked" : worst=="WARN" ? "skip-likely" : "apply" }

    # 锚点预命中（只读 dry-run）：对每条补丁跑 AnchorEngine，报告 A/B/C 哪级命中
    report.anchorDryRun = patches.map(p => anchorEngine.dryRun(image.readEntry(p.target), p.anchors))

    writeJson("reports/precheck-<ts>.json", report)
    printHuman(report)      # 表格：ID | 级别 | 证据(文件:offset/行号 + 片段) | 影响
    if any FAIL and not opts.force: exit 2
    exit 0
```

报告级别语义：**PASS**（证据充分）/ **WARN**（缺失但可降级，附影响说明与人工指引）/ **FAIL**（缺失且不可降级或区间外，附介入步骤）/ **DECLARED**（纯运行时声明，无静态判据）。

**应用流水线（apply.mjs）总序**（依赖序，任何一步 abort 即停、产出半成品会整体删除）：

```
① precheck（硬门禁，FAIL 即停）
② 原生补丁（patches.json 中 target 为原生 bundle 的条目，按依赖序：
   bootflow 5 补丁 → rail-layout → sidebar-css；addEntry: renderer/donnie-logo.png）
③ 插件整替（@donnie/brand/client.js 单文件替换，前置版本标记守卫 ≥v0.13）
④ 图标圆角化（manifest 预留条目，当前 disabled，工程师完成后翻 enabled）
⑤ integrity 重算（仅被改条目，SHA256 全文 + 4MB 分块）→ 旁路输出 app.asar.kit-<ts>
⑥ 全量自校验（verify.mjs：头部四项 / 条目总数 / unpacked 节点逐字节 /
   全部未改 packed 条目零差异 / 每条补丁 verify 断言 / 体积守卫）
⑦ deploy.ps1（检测 Donnie 退出 → 备份 app.asar.bak-<ts> → 替换 → SHA256 复核；绝不杀进程、不自动启动）
```

### 7. Manifest Schema（patches.json 条目示例）

```json
{
  "$schema": "./schema/patches.schema.json",
  "patches": [
    {
      "id": "rail-layout-collapsed-width",
      "target": "dsh/node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js",
      "kind": "replace",
      "anchors": [{
        "tiers": [
          { "tier": "exact", "find": "const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;", "replace": "const collapsedWidth = drawer || darwin ? 0 : 56;" },
          { "tier": "semantic", "find": "const\\s+collapsedWidth\\s*=\\s*drawer\\s*\\|\\|\\s*darwin\\s*\\|\\|\\s*windowsTitlebar\\s*\\?\\s*0\\s*:\\s*56\\s*;", "replace": "const collapsedWidth = drawer || darwin ? 0 : 56;" }
        ]
      }],
      "requires": ["dsh:version-range", "asar:header-formula"],
      "onMiss": {
        "level": "warn", "action": "skip",
        "reason": "上游可能已修复 titlebar collapsedWidth；需人工确认",
        "manual": "解包目标文件后 grep -n 'collapsedWidth'：若语义已是 'drawer || darwin ? 0 : 56' 则上游已修；若结构大改，更新本锚点后重跑"
      },
      "idempotentWith": ["const collapsedWidth = drawer || darwin ? 0 : 56;"],
      "verify": [{ "type": "contains", "value": "const collapsedWidth = drawer || darwin ? 0 : 56;" },
                 { "type": "not-contains", "value": "windowsTitlebar ? 0 : 56" }]
    },
    {
      "id": "sidebar-css-titlebar-collapsed",
      "target": "dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js",
      "kind": "replace",
      "anchors": [{
        "hashProbeClass": "_root",          // B 级：先用稳定类捕获 hash 前缀
        "tiers": [
          { "tier": "exact", "find": "[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_panelList,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_regionArea,[data-windows-titlebar] .z2y6OW_collapsed .z2y6OW_footArea{display:none}", "replace": "" },
          { "tier": "semantic", "find": "\\[data-windows-titlebar\\]\\s*\\._{H}_collapsed\\s+\\._{H}_panelList\\s*,\\s*\\[data-windows-titlebar\\]\\s*\\._{H}_collapsed\\s+\\._{H}_regionArea[\\s\\S]{0,120}?\\._{H}_footArea\\{display:none\\}", "replace": "", "note": "{H} 由 hashProbeClass 运行时捕获注入" },
          { "tier": "structural", "find": "\\[data-windows-titlebar\\]\\s*\\.(\\w+)_collapsed\\s+\\.\\1_(panelList|regionArea|footArea)[\\s\\S]{0,200}?display:\\s*none\\}", "replace": "", "note": "C 级：多段规则需循环匹配至不再命中" }
        ]
      }],
      "requires": ["slot:sidebar.footer.action", "dsh:version-range"],
      "onMiss": { "level": "warn", "action": "skip", "manual": "grep -n 'data-windows-titlebar.*collapsed' 目标文件，确认上游 CSS 结构" },
      "idempotentWith": [],
      "verify": [{ "type": "not-contains", "value": "data-windows-titlebar" , "scope": "collapsed.*footArea.*display:none" }]
    },
    {
      "id": "brand-plugin-replace",
      "target": "dsh/node_modules/@donnie/brand/client.js",
      "kind": "replace-file",                      // 整文件替换，无锚点
      "source": "plugin/client.js",
      "requires": ["entry:@donnie/brand/client.js", "slot:sidebar.footer.action", "svc:uiWorkspace.shape", "api:react-dom.root", "api:react-dom.legacy"],
      "onMiss": { "level": "abort", "action": "stop" },
      "guards": [{ "type": "version-marker", "pattern": "client plugin \\(v(\\d+)\\.(\\d+)\\)", "minVersion": "0.13" }],
      "verify": [{ "type": "sha256", "of": "plugin/client.js" }]
    },
    {
      "id": "welcome-logo-entry",
      "kind": "add-entry",
      "target": "renderer/donnie-logo.png",
      "source": "assets/donnie-logo.png",
      "requires": ["entry:welcome.files"],
      "verify": [{ "type": "entry-sha256", "of": "assets/donnie-logo.png" }]
    },
    {
      "id": "icon-rounding",
      "kind": "reserved",
      "enabled": false,
      "note": "任务 #3（工程师进行中）完成后：填 target/anchors/verify，置 enabled=true，升 kit 次版本号"
    }
  ]
}
```

`kind` 枚举：`replace`（锚点替换）/ `replace-file`（整文件）/ `append-block`（带 guard marker 的追加，welcome.css 用）/ `add-entry`（新条目）/ `reserved`（占位未启用）。所有 `verify` 断言与 `idempotentWith` 由引擎统一执行，不写在补丁逻辑里。

### 8. 安装顺序 / 回滚 / 版本化

- **安装顺序**：§6 之 ①→⑦。补丁间依赖由 `requires`（依赖矩阵）+ manifest 数组序（同文件内锚点先后）双保险。
- **回滚（两层）**：
  - 部署层：`rollback.ps1` 把最近 `app.asar.bak-<ts>` 复制回 + SHA256 复核（沿用现有回滚链惯例，bak 不自动清理，保留 ≥3 代）。
  - 补丁层（实验性，v1 不承诺）：`reports/apply-<ts>.json` 记录每条补丁的 post-state SHA256 与逆操作（replace 补丁的 new→old、append 的整块删除、add-entry 的条目移除），支持"只回滚某一条补丁"的精细逆向。
- **版本化**：`kit.json`：

```json
{
  "kitVersion": "1.0.0",
  "verifiedDsh": [
    { "version": "0.2.2-alpha.3", "build": "2026-11-08", "tag": "8bd073392e", "result": "已实测 11 轮部署" }
  ],
  "supportedTargets": ["installed-asar"],
  "patches": ["bootflow-welcome-5patch", "welcome-logo-entry", "rail-layout-collapsed-width", "sidebar-css-titlebar-collapsed", "brand-plugin-replace", "icon-rounding"],
  "engineCompat": { "node": ">=24", "asarFormula": "pickle-4field-v1" }
}
```

  **版本识别方法**：`AsarImage.detectDshVersion()` = 头部找 `dsh/package.json` 条目 → JSON.parse → `version` 字段；解析失败降级 grep `lib/main.js` 内版本字符串常量；两者皆失败 → 版本未知，D14 判 FAIL。**升级流程**：新版 DSH 预检 → 修锚点/矩阵 → 旁路产物实机验证 → `verifiedDsh` 追加一行 + `kitVersion` 升位（锚点/矩阵变更升次版本，引擎变更升主版本）。

### 9. Anything UNCLEAR（假设与遗留）

1. **图标圆角化**（任务 #3 进行中）未定稿——manifest 仅留 `reserved` 条目，其 target（OS 级图标 vs asar 内 icon.png）待其完成后补；kit 引擎不为其做任何特殊逻辑。
2. **C 级多段 CSS 规则**（display:none 三选一合并规则）上游可能拆成三条独立规则——引擎按"循环替换至不再命中"处理并计入命中数，若命中数 >3 视为漂移告警。此边界待实机新版验证。
3. **runtime 探测自动化**（在宿主里跑探测脚本收集服务形状）v1 不做：风险高（需在 Donnie 内执行代码），插件降级已覆盖；列为 v2 方向。
4. **`--force` 语义**：只放行 D14 版本区间 FAIL，其余 FAIL 不可越过——是否需要更细粒度越权，待工程师实现时与主理人确认。
5. 假设新版 DSH 仍为**已安装 asar 形态分发**（非源码构建）。若上游改签名/fuse 生效，整套 asar 手术路线作废，kit 的 tier1/源码 apply.ps1 路线是唯一退路——本 kit 不覆盖该场景，在 kit.json `supportedTargets` 显式声明。

---

## Part B · 任务分解

### 10. Required Packages

无新增第三方依赖（刻意零依赖）：
- node ≥ 24（内建 `node --test`、crypto、Buffer）
- PowerShell 5.1（deploy/rollback，已在系统内）

### 11. Task List（≤5，按依赖序）

| ID | 任务名 | Source Files | 依赖 | 优先级 |
|---|---|---|---|---|
| K1 | **kit 基础设施**：目录骨架 + kit.json + manifest schema + dependencies.json（D01-D16 全量）+ asar-lib.mjs（从 repack-sidebar.js 提取头/数据区/integrity/selfCheck/detectDshVersion） | `mod-kit/kit.json`、`manifest/schema/*.schema.json`、`manifest/dependencies.json`、`engine/asar-lib.mjs` | — | P0 |
| K2 | **锚点引擎 + 补丁清单迁移**：anchor-engine.mjs（三级锚点/hash 捕获/幂等/降级）+ patches.json + anchors/*.json（welcome 5 补丁、rail 2 处、品牌整替、logo add-entry、icon 预留）+ apply.mjs 流水线 | `engine/anchor-engine.mjs`、`engine/apply.mjs`、`manifest/patches.json`、`manifest/anchors/*.json` | K1 | P0 |
| K3 | **预检探测器**：precheck.mjs + 四类 probe（entry-exists/content-regex/self-check/version-range）+ 报告输出（JSON + 人类表格）+ 退出码门禁 | `engine/precheck.mjs` | K1 | P0 |
| K4 | **校验/部署/回滚**：verify.mjs（独立全量自校验）+ deploy.ps1 + rollback.ps1 + plugin/client.js 与 assets/donnie-logo.png 收编入 kit + reports 目录约定 | `engine/verify.mjs`、`engine/deploy.ps1`、`engine/rollback.ps1`、`plugin/client.js`、`assets/donnie-logo.png` | K1 | P1 |
| K5 | **单测 + 端到端干跑**：mini-asar 构造器 + bundle 摘录快照 + 漂移变体（hash 改名/变量改名/格式化）+ anchor/manifest/precheck/engine 四套测试 + 对现有 app.asar.sidebar-v13 旁路模式全流水线干跑（产物 sha 对齐 v13 基线） | `tests/**`、`tests/fixtures/**` | K2, K3, K4 | P0 |

### 12. Shared Knowledge（给工程师）

- asar 写入侧公式（已实测，勿改）：`[0]=4, [4]=8+jsonPadded, [8]=4+jsonPadded, [12]=jsonLen`；读取侧数据区起点 = `8 + u32@4`；JSON 从 offset 16 起对齐。
- **unpacked 条目**（本 asar 1567 个，~226MB）：offset 仅占位、数据在磁盘 `app.asar.unpacked/`，重建必须整体排除、头部节点逐字节保留（nodeSnapshot 快照比对）。
- integrity = SHA256 全文 + 4MB 分块数组，仅对被改条目重算。
- 补丁命中纪律：每锚点恰好 1 次命中；幂等宽容仅限"旧 0 次 + 新签名已存在"。
- 环境坑（实机启动）：必须清 `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS` / `NODE_EXTRA_CA_CERTS`；部署绝不杀 Donnie 进程，旁路模式（`DSH_ASAR_SRC`/`DSH_ASAR_OUT`）在运行期安全。
- 所有引擎文件 ESM（.mjs）；`original-fs` 缺失回退 `fs`（纯 node 下等价）。
- 输出统一写 `reports/`，CLI 退出码约定：0 可行 / 1 脚本错误 / 2 门禁拒绝 / 3 仅 WARN（`--allow-warn` 才继续）。

### 13. 任务依赖图

```mermaid
graph TD
    K1[K1 kit 基础设施<br/>kit.json + 依赖矩阵 + asar-lib] --> K2[K2 锚点引擎 + 补丁清单]
    K1 --> K3[K3 预检探测器]
    K1 --> K4[K4 校验/部署/回滚 + 资产收编]
    K2 --> K5[K5 单测 + 端到端干跑]
    K3 --> K5
    K4 --> K5
```

### 14. 单测策略（对应 K5，kit 自身质量门）

| 套件 | 覆盖 | 关键用例 |
|---|---|---|
| `anchor.test.mjs` | 三级锚点引擎 | ① 摘录快照原文：A 级命中；② hash 改名变体（`z2y6OW_`→`q8XkQ1_`）：A 失败→B 经 hashProbeClass 命中；③ 变量改名/格式化变体：B 失败→C 命中；④ 0 命中：走 onMiss 策略表；⑤ 双命中：拒绝替换；⑥ 幂等：新签名已存在→skip |
| `manifest.test.mjs` | schema 校验 | 必填字段/枚举（kind、onMiss.action、tier）/requires 引用存在的依赖 id/verify 断言可解析/icon-rounding 必须 enabled:false |
| `precheck.test.mjs` | 探测器 | 合成 mini-asar 注入/剔除各依赖证据 → 断言 PASS/WARN/FAIL 判级；D14 区间边界；D15 头部破坏即 FAIL；报告 JSON 可序列化、退出码正确 |
| `engine.test.mjs` | asar-lib + 全流水线 | mini-asar 头部 pickle 四字段往返一致；unpacked 条目节点快照逐字节不变；replace/add-entry/append-block 三 kind 端到端；integrity 重算后 verify 全过；体积守卫（产物 = 理论值）；干跑 v13 旁路产物与现有 v13 SHA256 对齐（证明迁移零回归） |

**fixture 纪律**：`bundle-excerpts/` 冻结自 0.2.2-alpha.3 实机提取文本（附来源 offset 注释），`mutated/` 变体由脚本派生，禁止手写臆造"上游长什么样"。
