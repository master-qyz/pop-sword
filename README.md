# 越斩越长 · pop-sword

> 最新的四代已改名《串串勇者剑长长》，在 `v4/` 目录，计划见 [docs/V4.md](docs/V4.md)。下面说的是一代。

俯视角 3D 动作割草游戏：勇者的宝剑每砍中一次就会变长，越长能砍断的东西越大。

运行（零依赖，需要 Node 18+）：

```bash
node tools/serve.mjs
```

然后打开 http://localhost:5173/ 。

| 操作 | 键鼠 | 手柄 | 触屏 |
|---|---|---|---|
| 移动 | WASD / 方向键 | 左摇杆 | 左侧拖动 |
| 挥剑 | 按住左键（J） | X / RT | 自动，或按住"斩" |
| 突刺 | 右键 / E（K） | B / LT | "刺" |
| 闪避 | 空格 / Shift（L） | A / RB | "闪" |
| 奥义 | Q / R / 中键（U） | Y / LB | "万丈" |
| 暂停 | Esc / P | Start | 右上角 |

设计与模块接口见 [docs/DESIGN.md](docs/DESIGN.md)。第三方：three.js（MIT）、站酷庆科黄油体（OFL 1.1）。
