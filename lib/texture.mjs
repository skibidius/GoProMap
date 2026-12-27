// Decorative contour paper. This is a repeating graphic, not a terrain elevation model.
export function makeTexture(style) {
  const canvas = new OffscreenCanvas(1024, 1024),
    c = canvas.getContext('2d')
  c.scale(2, 2)
  const N = 160,
    step = 512 / N
  const levels = Array.from({ length: 44 }, () => new Path2D())
  const sin = Math.sin,
    cos = Math.cos
  const grid = Array.from({ length: N + 1 }, (_, x) =>
    Float32Array.from({ length: N + 1 }, (_, y) => {
      const u = (x / N) * 2 * Math.PI,
        v = (y / N) * 2 * Math.PI
      return (
        22 +
        5 * sin(u + v + 0.6 * cos(2 * v)) +
        4 * cos(2 * u - v + 0.55 * cos(2 * u + v)) +
        3 * sin(2 * v + 0.47 * cos(3 * u)) +
        2 * cos(3 * v + u) +
        1.4 * cos(4 * u - 2 * v) +
        0.45 * sin(5 * v - 3 * u) +
        0.2 * cos(9 * u + 6 * v)
      )
    }),
  )
  for (let x = 0; x < N; x++)
    for (let y = 0; y < N; y++) {
      const a = grid[x][y],
        b = grid[x + 1][y],
        d = grid[x][y + 1],
        e = grid[x + 1][y + 1]
      const lo = Math.ceil(Math.min(a, b, d, e)),
        hi = Math.floor(Math.max(a, b, d, e))
      for (let h = lo; h <= hi; h++) {
        const path = levels[h]
        let done = false
        const add = (i, j) => {
          const u = (x + i) * step,
            v = (y + j) * step
          if (!done) path.moveTo(u, v)
          else path.lineTo(u, v)
          done = !done
        }
        if (a < h !== b < h) add((h - a) / (b - a), 0)
        if (b < h !== e < h) add(1, (h - b) / (e - b))
        if (e < h !== d < h) add((h - d) / (e - d), 1)
        if (d < h !== a < h) add(0, (h - a) / (d - a))
      }
    }
  c.strokeStyle = style.ink
  c.lineCap = 'round'
  levels.forEach((p, i) => {
    c.globalAlpha = i % 5 ? 0.165 : 0.29
    c.lineWidth = i % 5 ? 0.84 : 1.28
    c.stroke(p)
  })
  return canvas
}

export function dots(c, w, h, dx, dy, color) {
  c.fillStyle = color
  c.globalAlpha = 0.21
  c.beginPath()
  for (let x = (dx % 18) - 18; x < w + 18; x += 18)
    for (let y = (dy % 18) - 18; y < h + 18; y += 18) {
      c.moveTo(x + 1, y)
      c.arc(x, y, 0.95, 0, Math.PI * 2)
    }
  c.fill()
  c.globalAlpha = 1
}
