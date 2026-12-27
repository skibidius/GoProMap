import { makeTrack, metres } from './track.mjs'

const modes = {
  sport: { speed: 33.34, altitude: 6000, vertical: 18 },
  drive: { speed: 100, altitude: 6000, vertical: 36 },
  flight: { speed: 350, altitude: 15000, vertical: 140 },
}

// Require a plausible run of measurements. A valid fix flag alone is insufficient
// in places with poor satellite visibility or severe interference.
export function filterGPS(raw, mode = 'sport') {
  const limits = modes[mode] || modes.sport
  const kept = []
  let run = []
  function flush() {
    if (run.length >= 3 && run.at(-1).t - run[0].t >= 1.5) {
      run[0] = { ...run[0], cut: true }
      for (const p of run) kept.push(p)
    }
    run = []
  }
  for (const p of raw) {
    if (p.speed > limits.speed || p.speed < 0 || p.alt > limits.altitude || (p.alt != null && p.alt < -480))
      continue
    const a = run.at(-1)
    if (a) {
      const dt = p.t - a.t
      const step = metres(a, p)
      const climb = p.alt != null && a.alt != null ? Math.abs(p.alt - a.alt) : 0
      if (
        dt <= 0 ||
        dt > 2.5 ||
        step > Math.max(9, limits.speed * dt * 1.35) ||
        climb > Math.max(5, limits.vertical * dt)
      )
        flush()
    }
    run.push(p)
  }
  flush()
  return makeTrack(kept, { smooth: true, gap: 2.5 })
}
