# Wayout 多地图验收记录

2026-12-14 · [实施规格 1.0](multi-maze-spec.md) · [离线包](../output/wayout-multi-maze.zip)

**已上线，自动化检查通过。** 本次环境没有连接可用的 Android 或 iOS 真机。仍待在手机和桌面上试玩校准难度，在真机上检查握持、边缘手势、选图与结算，并补充真机截图。

## 线上验证

2026-12-14 已将[六图版 140e8dfb](https://140e8dfb.labyrinthgame.pages.dev/)部署到 [Cloudflare Pages 正式站点](https://labyrinthgame.pages.dev/)。正式域名和本次部署地址的五个游戏文件均与离线包逐字节相同。原有[规格文档](https://labyrinthgame.pages.dev/docs/multi-maze-spec.md)和 [PDF 下载](https://labyrinthgame.pages.dev/output/pdf/wayout-multi-maze-spec.pdf)保持原址和内容。

Chromium 桌面和触屏模拟分别在正式域名通关六图，验证 Next、末关 Select、刷新后逐图显示的最佳成绩和上次开局地图。若需回退，可在 Pages 中恢复[上一版 62d5d954](https://62d5d954.labyrinthgame.pages.dev/)，保留浏览器本地记录。

## 地图实测

按四向相邻格计算最短路。六图各有 192 格，均从起点全图可达。Classic 墙码的 SHA-256 与基线一致，另外五张图与规格附录逐项一致。

| 地图 | 等级 | 最短格数 | 转弯 | 死胡同 | 最短路线数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 01 Classic | 3 | 42 | 15 | 48 | 1 |
| 02 Garden | 1 | 18 | 2 | 38 | 1 |
| 03 Crossroads | 2 | 31 | 7 | 51 | 1 |
| 04 Loops | 3 | 36 | 10 | 45 | 2 |
| 05 Spiral | 4 | 69 | 9 | 30 | 1 |
| 06 Abyss | 5 | 92 | 52 | 36 | 1 |

## 验收结果

在 macOS、Node.js 22.22.2、Playwright 1.60.0 和 Chromium 148 上，依次执行 `npm ci`、`npx playwright install chromium` 和 `npm test`。测试先执行[关卡校验](../tests/mazes.cjs)，再检查[菜单与存储](../tests/maze-menu.cjs)、[路线与计时](../tests/maze-routes.cjs)和[原有触控](../tests/mobile-controls.cjs)。

| 用例 | 通过的检查 |
| --- | --- |
| T01–T02 | 损坏墙面、ID 和连通性的副本均被拒绝。浏览器遇到坏图显示 Map error，禁用 Start，仍能切图。Classic 原路线可通关，向东走 9 步后受阻，右转 4 次后在第 7 列朝南。 |
| T03–T04 | 01 与 06 可循环浏览。取消预览和查看成绩不改默认图。十字路口退出或刷新重开均回到起点，未知 ID 回退到经典。 |
| T05 | 键鼠和触屏环境各走通七条路线，含回廊两条等长路线。逐步核对位置与朝向，检查第一人称门洞与俯视图标记，从南侧格心面北前进第 3 步即通关。 |
| T06 | 游玩 2 秒、看图 3 秒、暂停 8 秒、再玩 1.8 秒，显示 6 秒。结算停留 30 秒后下一局用时 2.4 秒，显示 2 秒。 |
| T07–T08 | Classic 旧纪录 86 秒不变。Garden 依次用时 68、68、67、90 秒，仅首次和第三次刷新。非法值、拒读、写入失败和彻底禁用存储均已覆盖。 |
| T09–T10 | 长按通关松手和点结算空白处均留在结算页。Menu、Next、末关 Select 按预期跳转。检查翻页热区、键盘重复、Tab 焦点、中文播报和最大安全整数的完整显示。 |
| T11 | 在 320 × 568、390 × 844、568 × 320、844 × 390 下模拟安全区。屏外按键至少 44 × 44 CSS 像素。旋转、地图往返、手势、连续移动和减少动态效果均通过。 |
| T12 | 从五个文件组成的独立目录离线直开和通过本地静态 HTTP 访问，各走通七条路线。未发现额外资源请求、加载失败或页面异常。候选 ZIP 内五个文件与测试源码逐字节相同。 |

Playwright 默认保持标签页可见，T06 在自动化套件中模拟 `visibilitychange`。另用独立 Chromium 临时配置关闭焦点模拟，实际切换两个标签页，确认第一人称视角与俯视图都收到浏览器发出的隐藏、显示事件，切回来时都停在暂停菜单。

## 触屏模拟截图

Chromium 模拟 390 × 844 竖屏。图中的 68 秒由测试时钟控制。

<p>
  <img src="screenshots/select-maze.png" width="31%" alt="选图页，03 十字路口，难度 2">
  <img src="screenshots/maze-result.png" width="31%" alt="十字路口通关，68 秒刷新纪录">
  <img src="screenshots/best-time.png" width="31%" alt="最佳用时，十字路口 68 秒">
</p>
