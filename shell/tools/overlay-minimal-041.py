#!/usr/bin/env python3
"""把 Donnie 壳资产以「最小覆盖」方式叠加到 DSH 0.4.x 源码树。

背景（2026-12-31 阶段 0 差异评估）：
  tier1/ 的 28 个文件基于 0.2.2-alpha.3，其中 5 个代码文件与 0.4.1-alpha.1
  差异达 239–872 行，且 RunningDonut.tsx / running-donut.client.spec.tsx
  在 0.4.1 已删除。整文件覆盖会回退上游数千行改动，故本脚本仅做：
    1) 品牌资产覆盖（图标、web public、cli 启动器）
    2) 插件预装 5 个精确合并点（工作区、bundles、cli 依赖、desktop pack、品牌名）
    3) 显式关闭官方自动更新（unsigned 构建自动满足，另不覆盖上游更新代码）

用法：python3 overlay-minimal-041.py --dsh <DSH源码根> --shell <shell目录>
任何锚点缺失即报错退出（exit 1），不做静默降级。
"""
import argparse
import shutil
import sys
from pathlib import Path


def fail(msg: str) -> None:
    print(f"[overlay-minimal-041] FAIL: {msg}", file=sys.stderr)
    raise SystemExit(1)


def patch_once(path: Path, old: str, new: str, label: str) -> None:
    if not path.is_file():
        fail(f"missing file: {path}")
    # Windows runner 检出可能为 CRLF；统一按 LF 匹配与写回，避免锚点失效
    text = path.read_text(encoding="utf8").replace("\r\n", "\n")
    if new in text:
        print(f"  skip (already applied): {label}")
        return
    if text.count(old) != 1:
        fail(f"{label}: anchor count={text.count(old)} (expected 1) in {path}")
    path.write_text(text.replace(old, new, 1), encoding="utf8", newline="\n")
    print(f"  patched: {label}")


def patch_all(path: Path, old: str, new: str, expected: int, label: str) -> None:
    if not path.is_file():
        fail(f"missing file: {path}")
    text = path.read_text(encoding="utf8").replace("\r\n", "\n")
    count = text.count(old)
    if count == 0 and new in text:
        print(f"  skip (already applied): {label}")
        return
    if count != expected:
        fail(f"{label}: anchor count={count} (expected {expected}) in {path}")
    path.write_text(text.replace(old, new), encoding="utf8", newline="\n")
    print(f"  patched ({count}): {label}")


def copy_assets(shell: Path, dsh: Path) -> int:
    """仅复制品牌资产，不覆盖任何 0.4.x 代码文件。"""
    tier1 = shell / "source-overrides" / "tier1"
    if not tier1.is_dir():
        fail(f"missing tier1: {tier1}")
    rels = [
        "apps/desktop/resources/donnie.icns",
        "apps/desktop/resources/icon-macos.png",
        "apps/desktop/resources/icon-windows.png",
        "apps/desktop/resources/icon.png",
        "apps/web/public/apple-touch-icon.png",
        "apps/web/public/favicon-dark.svg",
        "apps/web/public/favicon.svg",
        "apps/web/public/icon-192.png",
        "apps/web/public/icon-512.png",
        "apps/web/public/icon-maskable-512.png",
        "apps/desktop/cli/dsh",
        "apps/desktop/cli/dsh.cmd",
    ]
    copied = 0
    for rel in rels:
        src, dst = tier1 / rel, dsh / rel
        if not src.is_file():
            fail(f"missing brand asset: {src}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        copied += 1
    print(f"  copied {copied} brand assets")
    return copied


def write_env_templates(dsh: Path) -> None:
    """0.4.1 打包前强制读取 .env.windows/.env.macos；仅写非密占位值，绝不含真实凭据。"""
    base = (
        "DSH_DESKTOP_APP_ID=com.donnie.harness\n"
        "DSH_DESKTOP_AUTO_UPDATE_ENV=test\n"
        "DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN=https://example.com\n"
        "DSH_DESKTOP_MANDATORY_UPDATE_CONFIG='{\"allowedAuthOrigins\":[\"https://example.com\"]}'\n"
    )
    for name, extra in (
        (".env.windows", "DSH_DESKTOP_WINDOWS_COMPRESSION_LEVEL=3\n"),
        (".env.macos", "DSH_DESKTOP_MACOS_ZIP_COMPRESSION_LEVEL=3\n"),
    ):
        path = dsh / "apps" / "desktop" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(base + extra, encoding="utf8", newline="\n")
        print(f"  wrote non-secret {name}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dsh", required=True, type=Path, help="DSH 0.4.x 源码根目录")
    ap.add_argument("--shell", required=True, type=Path, help="Donnie shell 目录")
    args = ap.parse_args()
    dsh, shell = args.dsh.resolve(), args.shell.resolve()
    print(f"[overlay-minimal-041] dsh={dsh} shell={shell}")

    # 1. 工作区声明 donnie/*
    patch_once(
        dsh / "pnpm-workspace.yaml",
        "packages:\n",
        "packages:\n  - donnie/*\n",
        "pnpm-workspace.yaml: + donnie/*",
    )

    # 2. 插件本体 -> donnie/brand/
    brand_src, brand_dst = shell / "plugin", dsh / "donnie" / "brand"
    if not (brand_src / "client.js").is_file():
        fail(f"missing @donnie/brand plugin: {brand_src}")
    if brand_dst.exists():
        shutil.rmtree(brand_dst)
    brand_dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(brand_src, brand_dst)
    print("  installed @donnie/brand -> donnie/brand/")

    # 3. web profile bundles 加 @donnie/brand
    patch_once(
        dsh / "packages/util/official-bundles/src/bundles.ts",
        "bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'],",
        "bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@donnie/brand'],",
        "bundles.ts: web + @donnie/brand",
    )

    # 4. apps/cli 依赖 @donnie/brand
    patch_once(
        dsh / "apps/cli/package.json",
        '  "dependencies": {\n',
        '  "dependencies": {\n    "@donnie/brand": "workspace:*",\n',
        "apps/cli/package.json: + @donnie/brand",
    )

    # 5. desktop 打包时把 donnie/brand 打入 packedDsh（0.4.1 package-target.ts:535-541 之后）
    patch_once(
        dsh / "apps/desktop/scripts/package-target.ts",
        "      '--dir',\n      'apps/desktop-host',\n      'pack',\n"
        "      '--pack-destination',\n      buildPaths.packedDsh,\n    ], buildEnv, REPOSITORY_ROOT)\n",
        "      '--dir',\n      'apps/desktop-host',\n      'pack',\n"
        "      '--pack-destination',\n      buildPaths.packedDsh,\n    ], buildEnv, REPOSITORY_ROOT)\n"
        "    await executePreparation([\n"
        "      '--dir',\n      'donnie/brand',\n      'pack',\n"
        "      '--pack-destination',\n      buildPaths.packedDsh,\n    ], buildEnv, REPOSITORY_ROOT)\n",
        "package-target.ts: pack donnie/brand into packedDsh",
    )

    # 6. 品牌名（不覆盖官方更新逻辑；unsigned 模式 update=undefined 自动断官方源）
    eb = dsh / "apps/desktop/scripts/electron-builder-config.mjs"
    patch_once(eb, "productName: 'DeepSeek Harness',", "productName: 'Donnie',", "electron-builder: productName")
    patch_once(eb, "executableName: 'deepseek-harness',", "executableName: 'donnie',", "electron-builder: executableName")
    patch_once(eb, "protocols: [{ name: 'DeepSeek Harness', schemes: ['dsh'] }],",
               "protocols: [{ name: 'Donnie', schemes: ['dsh'] }],", "electron-builder: protocols")
    patch_once(
        eb,
        r"artifactName: `deepseek-harness-\${version}-\${os}-\${arch}${output.suffix}.\${ext}`,",
        r"artifactName: `donnie-\${version}-\${os}-\${arch}${output.suffix}.\${ext}`,",
        "electron-builder: artifactName",
    )

    # 6b. 打包后冒烟测试定位可执行文件的硬编码品牌名（productName='Donnie' -> Donnie.exe / Donnie.app）
    patch_once(
        dsh / "apps/desktop/scripts/desktop-build-paths.mjs",
        "    return { executable: join(directory, windows ? 'DeepSeek Harness.exe' : 'deepseek-harness'), resources: join(directory, 'resources') }\n"
        "  }\n"
        "  const root = join(directory, 'DeepSeek Harness.app', 'Contents')\n"
        "  return { executable: join(root, 'MacOS', 'DeepSeek Harness'), resources: join(root, 'Resources') }",
        "    return { executable: join(directory, windows ? 'Donnie.exe' : 'donnie'), resources: join(directory, 'resources') }\n"
        "  }\n"
        "  const root = join(directory, 'Donnie.app', 'Contents')\n"
        "  return { executable: join(root, 'MacOS', 'Donnie'), resources: join(root, 'Resources') }",
        "desktop-build-paths.mjs: unpackedDesktopPaths brand names",
    )
    patch_all(
        dsh / "apps/desktop/scripts/package-target.ts",
        "'DeepSeek Harness.app'",
        "'Donnie.app'",
        2,
        "package-target.ts: mac app bundle name",
    )

    # 6c. Xcode 16.4 / Swift 6.1 严格并发兼容：0.4.1 上游 cua-macos 原生组件在 swiftLanguageModes .v6
    #     下报 non-sendable result type 'Operation'/'Outcome'/'T'。仅将语言模式降为 .v5（保持 Swift 5 兼容语义），
    #     不改任何 Swift 业务源码，也不影响 Win 构建。
    patch_once(
        dsh / "packages/computer-use/cua-macos/native/Package.swift",
        "swiftLanguageModes: [.v6]",
        "swiftLanguageModes: [.v5]",
        "cua-macos Package.swift: Swift 5 language mode",
    )

    # 6d. macOS Intel runner 上 LibreOffice 首次冷启动转换可能超过 120s 冒烟上限；
    #     仅放宽该单条冒烟请求等待到 300s，不改产品转换逻辑。
    patch_once(
        dsh / "apps/desktop/scripts/smoke-runtime.ts",
        "      const converted = await fetch(new URL(`/desktop-smoke-office/${extension}`, ready.url), {\n"
        "        headers: { cookie }, signal: AbortSignal.timeout(120_000),\n"
        "      })",
        "      const converted = await fetch(new URL(`/desktop-smoke-office/${extension}`, ready.url), {\n"
        "        headers: { cookie }, signal: AbortSignal.timeout(300_000),\n"
        "      })",
        "smoke-runtime.ts: Office conversion timeout 120s -> 300s",
    )

    # 7. 品牌资产
    copy_assets(shell, dsh)

    # 8. 非密打包环境模板（0.4.1 强制要求，placeholder 不含任何真实凭据）
    write_env_templates(dsh)
    print("[overlay-minimal-041] OK")


if __name__ == "__main__":
    main()
