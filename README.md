# donnie-buildkit
魔改DSH。+imatrix模型，计费，链接等

---

## Donnie 壳资产子目录（`shell/`）

`huataohuang/donnie-buildkit` 仓库新增 `shell/` 子目录（由本地 `DonnieShell-Dist/` 逐文件导入，共 173 个文件），承载 Donnie 品牌壳资产与 `donnie-mod-kit`。本片段仅追加于仓库顶层 README 末尾，**不覆盖原有 README、LICENSE、CI 工作流与既有目录结构**。

- **定位与范围**：`shell/` 为纯复制装配的独立资产目录，仅含 Donnie 品牌壳资产与 `@donnie/brand` 单一插件（8 文件），不含律师工作台或任何第三方业务插件，不含 `app.asar*` 大文件、构建产物与运行日志。
- **版本基线**：品牌插件 `@donnie/brand` 浏览器半 `client.js@v0.17`（SHA256 `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc`，与 `shell/kit/plugin/client.js` 及历史源 `donnie-shell/donnie-plugin/client.js` 一致）；宿主半 `index.js@v0.7.1`；已实测 DSH `0.2.2-alpha.3`（tag `8bd073392e`）；`donnie-mod-kit` v1.0.0（16 条补丁 / 5 组锚点 / D01–D16 依赖矩阵，未新增 D17）；旁路基线 `app.asar.badge-h1` SHA256 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`。
- **两条融合路线**：路线 A（推荐、已实测）为 asar 级 mod-kit（`shell/kit/`，声明式锚点补丁 + 预检门禁 + 旁路产物 + 独立 verify，零第三方依赖）；路线 B 为从 DSH 源码构建（`shell/source-overrides/` + `shell/plugin/`，跟随上游新版 DSH 升级）。详见 `shell/README.md` 与 `shell/PACKAGING.md`（与 `shell/design/05-packaging.md` 逐字节一致）。
- **与现有 CI / Release 的关系**：`shell/` 为静态资产与开发工具目录，不参与仓库现有 CI 构建、不触发自动打包或发布流程，也不改动既有 Release 产物；既有 CI/Release 继续按原仓库定义运行。若后续发布新 Release 并以 Donnie 品牌壳为标准，应以 `shell/plugin/`（`client.js@v0.17`、`index.js@v0.7.1`）为品牌插件唯一源版本。
- **校验与已知边界**：在 `shell/` 下执行 `sha256sum -c verification/checksums.sha256`（172 行 GNU 格式）、`node plugin/robustness-unit-test.mjs`（158 passed）、`node --test kit/tests/*.test.mjs`（45 passed；外部 asar 基线缺失时 3 条硬验收自动 skip）。`shell/kit/manifest/anchors/bootflow.json` 中 4 条 canary 补丁保留已验证的写死日志路径，跨机分发前需按目标机调整或移除（详见 `shell/PACKAGING.md` §5.3 与 `shell/README.md` 已知边界）。
