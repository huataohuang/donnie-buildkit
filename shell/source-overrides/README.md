# source-overrides — 源码级覆盖层

本目录仅在**从 DSH 源码构建 / 套壳**时使用；asar 融合路线（`kit/`）不依赖这里任何文件。

| 子目录 | 来源 | 说明 |
|---|---|---|
| `dsh-overrides/` | `Donnie-迁移包-20261107/donnie-release-kit/dsh-overrides/`（36 文件，不含 `.DS_Store`） | 2026-11-04 DSH 基线 `8bd073392e`（0.2.2-alpha.3，2026-11-08 构建）的源码级覆盖，含历史版本；整文件覆盖到对应 DSH 源码树。注意此目录内插件为历史旧版（`@donnie/brand/client.js` 不在此目录，插件本体请用根目录 `plugin/` 与 `kit/plugin/`） |
| `tier1/` | `donnie-shell/overrides-tier1/`（28 文件） | 当前 DSH 源码参考覆盖，整文件复制、零合并；与 `dsh-overrides/` 对应文件按当前版本更新 |
| `tier2/` | `donnie-shell/overrides-tier2/pnpm-workspace.yaml` | tier2 合并点之一（`packages:` 加 `- donnie/*`）；其余 4 个 tier2 合并点清单见 `docs/README.md` §二 与 `docs/MANIFEST.md` |

## 使用边界

- 两条融合路线二选一（命名与根 `README.md` 及架构师 `design/05-packaging.md` 一致）：
  - **路线 A（asar 级 mod-kit，推荐、已实测）**：仅用 `kit/`（声明式 manifest + 锚点引擎 + 预检/补丁/校验），不需要本目录。
  - **路线 B（源码构建）**：拉目标 DSH 源码 → 套 `tier1/` 整文件覆盖 → 按 `docs/README.md` §二 手工合并 tier2 5 个文件 → 放置 `plugin/` 到 `donnie/brand/` → `pnpm install && pnpm run build && pnpm run package:desktop:win:x64:unsigned`。`dsh-overrides/` 是历史基线参照，不是当前版覆盖输入。
- 打包配置必须显式关闭官方自动更新（`electron-builder-config.mjs` 已含相关覆盖），否则一次官方更新会冲掉整个品牌层。
