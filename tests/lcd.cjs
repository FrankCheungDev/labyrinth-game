const assert = require('node:assert/strict');

// Compare the actual eight rows of dots against the bitmap font. Restore
// them before the browser can paint, leaving the game display untouched.
async function assertLine(page, y, text, margin = 0) {
  const matches = await page.locator('#pixels').evaluate((canvas, { y, text, margin }) => {
    const ctx = canvas.getContext('2d');
    const width = canvas.width - 2 * margin;
    const read = () => ctx.getImageData(margin, y, width, 8);
    const actual = read();
    try {
      ctx.clearRect(margin, y, width, 8);
      lcd.center(y, text);
      const expected = read();
      return lcd.width(text) <= width && actual.data.every((v, i) => v === expected.data[i]);
    } finally {
      ctx.putImageData(actual, margin, y);
    }
  }, { y, text, margin });
  assert(matches, `Expected "${text}" at LCD row ${y}`);
}

module.exports = { assertLine };
