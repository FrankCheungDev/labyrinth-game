# Wayout

**[Play in your browser](https://labyrinthgame.pages.dev/)** · [简体中文](README.zh-CN.md)

Find the exit of a 12 × 16 maze through a 101 × 54 pixel LCD. Each tap moves you a quarter of a cell or turns you 22.5°. Four taps make a right angle.

<p align="center">
  <img src="docs/screenshots/title.png" width="48%" alt="Wayout title screen with Options and Start keys">
  <img src="docs/screenshots/maze.png" width="48%" alt="First-person view of a corridor on the green LCD">
</p>

## Play locally

Download and extract the [source ZIP](https://github.com/FrankCheungDev/labyrinth-game/archive/refs/heads/main.zip) or clone the repository. Open `index.html` in a browser. The game works offline without a build step or a server.

Press **Start** or **Enter**. On the map, the arrow shows your position and heading. Look for the small doorway and reach that cell to finish. Your best time is saved in this browser when local storage is available.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Walk forward or backward | ↑ / ↓ or W / S | Tap or hold ↑ / ↓ |
| Turn left or right | ← / → or A / D | Tap a curved arrow |
| Open or close the map | M | Map / Back, or tap the center of the LCD |
| Pause and resume | Esc | Pause or hold the LCD, then choose Resume |

In portrait, the direction pad sits below the screen. In landscape, walk with your left thumb and turn with your right. You can also swipe on the LCD, or click its edges with a mouse.

<details>
<summary>Show the portrait controls</summary>

<img src="docs/screenshots/mobile.png" width="260" alt="Portrait layout with the maze, Map and Pause buttons, and a four-way pad">
</details>

## How it works

- [game.js](game.js) stores four walls per cell in one hexadecimal digit. It casts one ray per screen column and uses the first wall hit to determine the visible wall height.
- [lcd.js](lcd.js) draws the display pixel by pixel. The touch buttons use the same bitmap lettering as the menus.
- [index.html](index.html) and [style.css](style.css) provide the screen, controls and responsive layout. These four files are all you need for static hosting.

## Run the tests

With Node.js 22 and npm installed, run the following commands from the project root.

```sh
npm ci
npx playwright install chromium
npm test
```

The [Playwright test](tests/mobile-controls.cjs) opens the local HTML file in Chromium. It checks desktop input, four mobile viewport sizes, touch gestures, reduced motion and a full route to the exit. The test contains the solution.

## License

The source code, tests and documentation text are available under the [MIT License](LICENSE). The Wayout name, artwork, bitmap lettering, maze layout and screenshots are outside that grant. See the [rights notice](NOTICE.md) before reusing assets.
