# donnie-shell — Donnie 品牌壳套件（v1）

> Donnie = DSH（DeepSeek Harness）品牌壳，模型服务唯一来源 ai.imatrix.cc。
> 本套件与 DSH 版本解耦：**任何新版本发布 = 拉新版源码 → 套壳 → 打包**。
> 生成：2026-12-30 ｜ 适配基线：dsh 0.2.2-alpha.3（tag 8bd073392e）

## 一、套件结构

```
donnie-shell/
├── README.md                  ← 本文件（升级手册）
├── MANIFEST.md                ← 改动清单与适配基线
├── apply.ps1                  ← 一键套壳（Windows）
├── apply.sh                   ← 一键套壳（macOS/Linux）
├── donnie-plugin/             ← @donnie/brand 插件（登录/注册弹窗、账户卡、imatrix 代理、甜甜圈）
├── assets/                    ← 托盘图标 donnie-tray.ico
├── overrides-tier1/           ← 整文件覆盖（28 个文件，脚本直接复制，零合并）
├── overrides-tier2/           ← 需在新版源码上重新合并的文件（5 个，附合并说明）
├── tools/
│   └── repack-asar4.js        ← 通用 asar 补丁器（路线 B：官方安装包二进制改造）
└── design/                    ← 壳改造设计文档（开屏动画、控制面板）
```

## 二、新版本标准流程（每次 DSH 发新版照此办理）

```powershell
# 0. 准备：Node >= 24.22.3 + pnpm 11.28.5（corepack enable; corepack prepare pnpm@11.28.5 --activate）
#    国内网络：ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
#    清空 NODE_OPTIONS（宿主注入的 fs shim 会拦截符号链接）

# 1. 拉新版源码
git clone https://github.com/deepseek-ai/deepseek-harness
cd deepseek-harness
git checkout <新 tag，如 dsh-v0.4.0-rc.2>

# 2. 套壳（tier1 自动复制；tier2 逐个列出合并点）
powershell -File ..\donnie-shell\apply.ps1 -DshRoot .

# 3. 放置插件本体（不属于 overrides，脚本不代劳）
xcopy /E /I ..\donnie-shell\donnie-plugin donnie\brand

# 4. 安装依赖 + 门禁
$env:NODE_OPTIONS=''; pnpm install
$env:NODE_OPTIONS=''; pnpm run build      # 门禁必须全过

# 5. 打包（Windows x64）
pnpm run package:desktop:win:x64:unsigned  # 产物：donnie-{版本}-win-x64.exe
```

### tier2 合并点清单（apply.ps1 会逐项提示；这是每版唯一需要人参与的部分）

| # | 文件 | 合并内容 | 风险 |
|---|------|---------|------|
| 1 | `packages/bundle/web-app/cordis.patch.yml` | 在 `- insert:` 段末尾追加 imatrix 提供商行（baseURL/API key 环境变量名/默认模型） | 中：大文件，上游每版都在加行，按锚点追加即可 |
| 2 | `pnpm-workspace.yaml` | `packages:` 列表加 `- donnie/*` | 低 |
| 3 | `packages/util/official-bundles/src/bundles.ts` | `PROFILE_TEMPLATES.web.bundles` 数组加 `'@donnie/brand'`（预装接线） | 中：上游若重构该文件需按语义重放 |
| 4 | `apps/cli/package.json` | dependencies 加 `"@donnie/brand": "workspace:*"` | 低 |
| 5 | `apps/desktop/scripts/package-target.ts` | desktop-host pack 之后补 `--dir donnie/brand pack --pack-destination <packedDsh>` | 中：上游 0.4.x 已重构打包流水线，钩子点结构未变但需按新版重贴 |

## 三、已知断点与纪律

- **自动更新**：新版桌面带自动更新配置（旧版没有）。品牌壳必须决定：打包配置里显式关闭（`electron-builder-config.mjs` 已含相关覆盖），或改自有更新通道。**绝不能放任官方更新通道**——一次更新即冲掉整个品牌层。
- **删除三个旧鲸鱼文件**（上游基线可能已删，套壳前检查）：
  - `packages/client/ui-chat/src/client/assets/running-whale@2x.png`
  - `packages/client/ui-chat/src/client/chat/RunningWhaleTail.tsx`
  - `packages/client/ui-chat/tests/running-whale-tail.client.spec.tsx`
- **kit 进 git**：每次成功适配新版，把 kit 提交一版，MANIFEST 更新"适配基线"。
- **留 golden 参照**：每次构建成功后存一份成品 app.asar 为 golden，新版合并时 diff 出品牌层实际改动。

## 四、路线 B（无构建链机器的应急套壳）

`tools/repack-asar4.js` 是通用 asar 补丁器（按 SHA256 校验定位数据区、稳健头部、支持多补丁）。对官方安装包解包出的 app.asar 注入品牌层时用。**注意**：官方包自带自动更新，更新一次手术即失效，仅作应急。

## 五、当前状态

- 适配基线：dsh 0.2.2-alpha.3（2026-11-08 构建），门禁 10/10（历史验证）
- 待办：0.4.x 首次实战适配（见 design/ 与 MANIFEST.md）
