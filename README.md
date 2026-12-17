# AI World Kit

Turn a short JSON plan into a walkable Three.js village and a GLB file. Let an AI agent edit the plan while local scripts handle placement, collision checks, navigation, export and preview. No model API key required.

![Street view of the 60-house example](village.png)

## Quick start · 快速開始

Tested on macOS with Python 3.9.6, Node.js 24, npm and Google Chrome in /Applications. The pipeline reads Chrome's macOS Info.plist. Windows and Linux are currently unsupported.

下載並解壓縮後，在專案根目錄執行。現有版本需要 macOS、Python 3、Node.js、npm，以及安裝於 /Applications 的 Google Chrome。

```sh
npm ci
python3 run.py auto
```

Open `zone1/index.html` in the printed run directory. Use WASD, drag to look, Shift to speed up, M for overview and R to reset. The same folder contains `zone.glb` with GPU instancing.

終端會印出本次輸出目錄。先看 `result.json` 的 `passed` 和 `errors`，成功後開啟 `zone1/index.html` 漫遊。按 M 俯瞰、R 重設。六十戶範例生成 217 棵樹，檢查 64 條區內路線。可從 `report.md` 查看本輪摘要。

## Workflow · AI 操作方法

1. Edit only a plan. Start with [the village](plans/village.plan.json) or [the slope](fixtures/slope.plan.json). Use [east, height, south] in metres. Keep the seed fixed for repeatable placement.
2. Run `python3 run.py auto fixtures/slope.plan.json` for one plan. Without arguments, auto scans plans/. Run the two examples separately because they share an origin.
3. Read result.json first. Fix the plan on failure. Cached stages are listed separately. Use `python3 run.py full` to force a rebuild of plans/.
4. Run `python3 test_auto.py` for cache, overlap, crowding and corruption checks.

給 AI 的操作指引見 [AGENTS.md](AGENTS.md)。坡道與村莊共用原點，請分開執行。只測指定範圍，單層地表、建物外殼、區內尋路。跨區通行、遊戲整合與 Token 節省比例均未驗證。

AI-assisted, pending human review. [MIT License](LICENSE). Dependencies retain their own licenses.
