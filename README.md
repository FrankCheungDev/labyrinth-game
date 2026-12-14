# Wayout

**[Play in your browser](https://labyrinthgame.pages.dev/)** · [简体中文](README.zh-CN.md)

Explore six 12 × 16 mazes through a 101 × 54 pixel LCD. Each tap moves you a quarter of a cell or turns you 22.5°. Four taps make a right angle.

<p align="center">
  <img src="docs/screenshots/title.png" width="48%" alt="Wayout title screen with Options and Start keys">
  <img src="docs/screenshots/maze.png" width="48%" alt="First-person view of a corridor on the green LCD">
</p>

## Play locally

Download and extract the [source ZIP](https://github.com/FrankCheungDev/labyrinth-game/archive/refs/heads/main.zip) or clone the repository. Open `index.html` in a browser. The game works offline without a build step or a server.

Press **Start** or **Enter** to play Classic the first time. After that, Start takes you to the beginning of the last maze you started. To pick any of the six, open **Options → Select maze**, use ← / → or tap the arrows, then choose **Start**. **Back** cancels the preview.

| Maze | Level | What to expect |
| --- | --- | --- |
| 01 Classic | 3 | The original route |
| 02 Garden | 1 | Long straight paths and few turns |
| 03 Crossroads | 2 | A series of four-way junctions |
| 04 Loops | 3 | Two equally short routes |
| 05 Spiral | 4 | A corridor winding inward |
| 06 Abyss | 5 | Tight turns and long detours |

On the map, the arrow shows your position and heading. Enter the cell marked with a doorway to finish. **Menu** returns to the title. **Next** starts the next maze with a fresh timer. After Abyss, **Select** opens the maze list at 06.

Check each maze’s record in **Options → Best time**. The clock runs in the maze and on the map. Pausing or switching tabs stops it. The browser keeps your previous Classic record and saves each new maze’s best time separately. If storage is unavailable, reloading the page clears your new records and maze choice.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Open Options from the title | O or ↓ | Options |
| Browse mazes or records | ← / →, A / D or 4 / 6 | Tap a side arrow |
| Confirm | Enter or Space | Tap a menu item or the right soft key |
| Go back | Esc or Backspace | Back, or Menu after finishing |
| Walk forward or backward | ↑ / ↓ or W / S | Tap or hold ↑ / ↓ |
| Turn left or right | ← / → or A / D | Tap a curved arrow |
| Open or close the map | M | Map / Back, or tap the center of the LCD |
| Pause and resume | Esc | Pause or hold the LCD, then choose Resume |

In portrait, the direction pad sits below the screen. In landscape, walk with your left thumb and turn with your right. You can also swipe on the LCD, or click its edges with a mouse. To abandon a run without recording a time, choose **Pause → End game**.

<details>
<summary>Show the portrait controls</summary>

<img src="docs/screenshots/mobile.png" width="260" alt="Portrait layout with the maze, Map and Pause buttons, and a four-way pad">
</details>

## How it works

- [mazes.js](mazes.js) holds the six layouts and validates them. One hexadecimal digit represents the four walls of a cell.
- [game.js](game.js) handles play, menus and records. It casts one ray per screen column and uses the first wall hit to determine the visible wall height.
- [lcd.js](lcd.js) draws the display pixel by pixel. The touch buttons use the same bitmap lettering as the menus.
- [index.html](index.html) and [style.css](style.css) provide the screen, controls and responsive layout. Keep all five files together for offline play or static hosting.

## Run the tests

With Node.js 22 and npm installed, run the following commands from the project root.

```sh
npm ci
npx playwright install chromium
npm test
```

[Maze checks](tests/mazes.cjs) run first and report route statistics. Playwright then checks [menus and storage](tests/maze-menu.cjs), [timing and seven routes across all six mazes](tests/maze-routes.cjs), and [desktop controls, touch gestures, four mobile viewports and reduced motion](tests/mobile-controls.cjs) in Chromium. The tests cover both local files and static HTTP hosting. The test code contains spoilers.

The [verification report in Chinese](docs/multi-maze-verification.md) includes route statistics, test results and mobile browser emulation screenshots.

## License

The source code, tests and documentation text are available under the [MIT License](LICENSE). The Wayout name, artwork, bitmap lettering, maze layout and screenshots are outside that grant. See the [rights notice](NOTICE.md) before reusing assets.
