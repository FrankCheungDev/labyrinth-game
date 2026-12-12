# Wayout

**[在线试玩](https://labyrinthgame.pages.dev/)** · [English](README.md)

透过 101 × 54 像素的绿色液晶屏，在一座 12 × 16 格的迷宫里找到出口。每次点按前进或后退 ¼ 格，转向一次为 22.5°，连点四次就能转过一个直角。

<p align="center">
  <img src="docs/screenshots/title.png" width="48%" alt="Wayout 标题画面，下方有选项和开始键">
  <img src="docs/screenshots/maze.png" width="48%" alt="从第一人称视角看到的绿色液晶迷宫走廊">
</p>

## 本地游玩

[下载源码压缩包](https://github.com/FrankCheungDev/labyrinth-game/archive/refs/heads/main.zip)并解压，或克隆仓库。用浏览器直接打开 `index.html` 即可离线游玩，无需构建或启动服务器。

点击 **Start** 或按回车开始。地图上的箭头代表你的位置和朝向，门形标记是出口。进入出口所在的格子即可通关。浏览器允许本地存储时，游戏会在本机保存最佳用时。

| 操作 | 键盘 | 触屏 |
| --- | --- | --- |
| 前进或后退 | ↑ / ↓ 或 W / S | 点按或按住 ↑ / ↓ |
| 左转或右转 | ← / → 或 A / D | 点按弯箭头 |
| 查看地图或返回 | M | 点 Map / Back，或轻点画面中央 |
| 暂停和继续 | Esc | 点 Pause 或长按画面，选 Resume 继续 |

竖屏时，十字键位于画面下方。横屏时，左手控制移动，右手控制转向。也可以直接在画面上滑动，或用鼠标点击画面边缘。

<details>
<summary>查看竖屏操作界面</summary>

<img src="docs/screenshots/mobile.png" width="260" alt="竖屏游戏界面，迷宫下方是地图键、暂停键和十字键">
</details>

## 实现原理

- [game.js](game.js) 用一位十六进制数记录每格的四面墙。屏幕每列投射一条射线，根据射线最先碰到的墙面计算显示高度。
- [lcd.js](lcd.js) 逐点绘制游戏画面，触屏按键和游戏菜单共用点阵字形。
- [index.html](index.html) 和 [style.css](style.css) 负责屏幕、按键和横竖屏布局。部署到静态网站时，只需以上四个文件。

## 运行测试

安装 Node.js 22 和 npm 后，在仓库根目录执行以下命令。

```sh
npm ci
npx playwright install chromium
npm test
```

[Playwright 测试](tests/mobile-controls.cjs)使用 Chromium 直接打开本地页面，覆盖桌面操作、四种手机屏幕尺寸、触控手势、减少动态效果和完整通关流程。脚本包含通关路线，想自行探索的玩家可以跳过源码。布局和按键细节见[手机操作方案](docs/mobile-controls.md)。

## 许可

项目代码、测试和文档文字采用 [MIT 许可证](LICENSE)。Wayout 名称、美术、点阵字形、迷宫布局和截图单独保留权利，复用前请阅读[权利与署名说明](NOTICE.md)。
