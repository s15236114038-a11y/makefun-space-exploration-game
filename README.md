[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/s15236114038-a11y/makefun-space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/s15236114038-a11y/makefun-space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

# 回声航线 · Echo Atlas

一艘勘探船, 和过去的自己合作, 在一片静默星区里找齐三颗星球, 再滑过最后一座桥。

双击 `game/index.html`, 即可在桌面浏览器离线游玩, 不需要联网。

## 玩法

- **扫描**: 按空格发射脉冲, 回波会把星球的位置带回来。等回波抵达船边时按 F, 就能顺着回波滑过去, 不花电量。
- **测向**: 黑暗里有两个同频月影, 一个是真, 一个是镜像。横移拉开基线再扫一次, 比较两色测距落点, 点出镜像。
- **反射**: 识别冰晶后, 移动飞船改变反射线的方向, 对准赤砾背阴的天线发射脉冲, 点亮中继站。
- **推断**: 着陆霜汐与赤砾各取一条测绘线, 交点就是归声。飞到交点 220 km 内再扫一次, 检验推断。
- **双时航行**: 着陆归声, 进入双时装置。第一程记录航迹与发声时刻, 第二程与重演的自己合作: 双核同应、踏板闸门、提前半秒发声。
- **最后一座桥**: 接通半秒回路后, 在裂隙左岸飞出一条轨道, 借惯性滑入对面的泊位。

## 操作

| 操作 | 按键或鼠标 |
| --- | --- |
| 飞行 | WASD 或方向键, 点按可微调位置 |
| 发射扫描脉冲 | 空格, 每次消耗 8% 电量 |
| 回波抵达后乘波 | F 或点击乘波按钮, 有效窗口约 3 秒 |
| 标记航标 | 点击飞行视窗中的已发现星球, 或星图中的星体 |
| 着陆、起飞 | E 或对应按钮 |
| 查看、收起星图 | M |
| 查看、收起日志 | J |
| 呼叫救援、确认返回 | R, 进入救援窗口后再按 R |

## 文件

- `game/index.html`、`game/style.css`: 中文界面、布局与操作面板。
- `game/game.js`: 飞行、扫描、导航、日志、地表交互与 Web Audio 回响。
- `game/art.js`: 用 Canvas 2D 生成的星云、星面、飞船与引擎光。
- `game/echo.js`: 航迹采样、回放、双时关卡、时间轨与地表仪器绘制。
- `game/prism.js`、`game/bridge.js`: 双位置测量、晶面反射、轨迹乘行与惯性停泊。
- `main.ts`: 交件程序, 把 `game/` 与 `screenshots/` 复制到 `/output` 并写出 `dossier.json`。
- `screenshots/`: 实机截图, 第一张为封面。

## 参赛

本仓库为 make.fun「Make the best space exploration game」($175, 50 个获奖名额)的参赛作品,
比赛页面: https://make.fun/bounty/best-space-exploration-game-20261204-1200
