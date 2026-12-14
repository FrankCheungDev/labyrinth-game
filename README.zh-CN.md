# Wayout

**[在线试玩](https://labyrinthgame.pages.dev/)** · [English](README.md)

透过 101 × 54 像素的绿色液晶屏，探索六座 12 × 16 格的迷宫。每次点按前进或后退 ¼ 格，转向一次为 22.5°，连点四次就能转过一个直角。

<p align="center">
  <img src="docs/screenshots/title.png" width="48%" alt="Wayout 标题画面，下方有选项和开始键">
  <img src="docs/screenshots/maze.png" width="48%" alt="从第一人称视角看到的绿色液晶迷宫走廊">
</p>

## 本地游玩

[下载源码压缩包](https://github.com/FrankCheungDev/labyrinth-game/archive/refs/heads/main.zip)并解压，或克隆仓库。用浏览器直接打开 `index.html` 即可离线游玩，无需构建或启动服务器。

首次点 **Start** 或按回车进入经典迷宫。以后再选 Start，会从最近一次开局的迷宫起点出发。六张图全部开放，在 **Options → Select maze** 中按 ← / → 或点两侧箭头浏览，点 **Start** 开局。点 **Back** 取消预览，默认地图保持不变。

| 迷宫 | 等级 | 特点 |
| --- | --- | --- |
| 01 Classic 经典 | 3 | 保留原有路线 |
| 02 Garden 花园 | 1 | 直道长，转弯少 |
| 03 Crossroads 十字路口 | 2 | 连续经过四向路口 |
| 04 Loops 回廊 | 3 | 两条等长的最短路线 |
| 05 Spiral 螺旋 | 4 | 沿走廊向内绕行 |
| 06 Abyss 深渊 | 5 | 转弯密集，岔路长 |

俯视图上的箭头代表你的位置和朝向，进入门形标记所在的格子即可通关。点 **Menu** 回标题，点 **Next** 开始下一张图，计时归零。通关深渊后，点 **Select** 回到选图页，停在 06。

在 **Options → Best time** 查看各图的最佳用时。游玩和看地图都计时，暂停或切到后台会停表。浏览器会保留原有的经典迷宫纪录，其他五图分别保存成绩。若浏览器禁用存储，刷新页面后本次选图和新纪录会丢失。

## 操作

| 操作 | 键盘 | 触屏 |
| --- | --- | --- |
| 从标题打开选项 | O 或 ↓ | 点 Options |
| 浏览迷宫或成绩 | ← / →、A / D 或 4 / 6 | 点两侧箭头 |
| 确认 | 回车或空格 | 点菜单项或右软键 |
| 返回 | Esc 或退格 | 点 Back，通关后点 Menu |
| 前进或后退 | ↑ / ↓ 或 W / S | 点按或按住 ↑ / ↓ |
| 左转或右转 | ← / → 或 A / D | 点按弯箭头 |
| 查看地图或返回 | M | 点 Map / Back，或轻点画面中央 |
| 暂停和继续 | Esc | 点 Pause 或长按画面，选 Resume 继续 |

竖屏时，十字键位于画面下方。横屏时，左手控制移动，右手控制转向。也可以直接在画面上滑动，或用鼠标点击画面边缘。选 **Pause → End game** 可放弃本局，返回标题且不计成绩。

<details>
<summary>查看竖屏操作界面</summary>

<img src="docs/screenshots/mobile.png" width="260" alt="竖屏游戏界面，迷宫下方是地图键、暂停键和十字键">
</details>

## 实现原理

- [mazes.js](mazes.js) 存放并校验六张地图，用一位十六进制数记录每格的四面墙。
- [game.js](game.js) 处理对局、菜单和成绩。屏幕每列投射一条射线，根据射线最先碰到的墙面计算显示高度。
- [lcd.js](lcd.js) 逐点绘制游戏画面，触屏按键和游戏菜单共用点阵字形。
- [index.html](index.html) 和 [style.css](style.css) 负责屏幕、按键和横竖屏布局。离线游玩或部署到静态网站时，将以上五个文件放在同一目录即可。

## 运行测试

安装 Node.js 22 和 npm 后，在仓库根目录执行以下命令。

```sh
npm ci
npx playwright install chromium
npm test
```

测试先[校验关卡](tests/mazes.cjs)并输出逐图统计，再由 Playwright 在 Chromium 中检查[菜单和存储](tests/maze-menu.cjs)、[计时与六图七条通关路线](tests/maze-routes.cjs)，以及[桌面操作、四种手机屏幕尺寸、触控手势和减少动态效果](tests/mobile-controls.cjs)。测试覆盖离线直开和静态 HTTP 访问。脚本包含通关路线，想自行探索的玩家可以跳过源码。布局和按键细节见[手机操作方案](docs/mobile-controls.md)。

逐图统计、测试结果和浏览器模拟截图见[多地图验收记录](docs/multi-maze-verification.md)。

## 许可

项目代码、测试和文档文字采用 [MIT 许可证](LICENSE)。Wayout 名称、美术、点阵字形、迷宫布局和截图单独保留权利，复用前请阅读[权利与署名说明](NOTICE.md)。
