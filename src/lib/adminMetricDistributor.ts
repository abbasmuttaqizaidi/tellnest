export interface DistributeAcrossChaptersInput {
  chapterCount: number
  targetTotal: number
  minPerChapter: number
  maxPerChapter: number
  rng?: () => number
}

export type DistributeAcrossChaptersResult =
  | {
      ok: true
      values: number[]
      total: number
      min: number
      max: number
    }
  | {
      ok: false
      error: string
      minPossible: number
      maxPossible: number
    }

/**
 * Distributes an exact integer `targetTotal` across `chapterCount` chapters so
 * EVERY chapter value stays strictly within `[minPerChapter, maxPerChapter]`,
 * and `sum(values) === targetTotal` exactly.
 *
 * Uses an O(n) bounded random walk followed by a Fisher-Yates shuffle so the
 * spread looks natural across chapters with zero positional bias.
 */
export function distributeTotalAcrossChapters(
  input: DistributeAcrossChaptersInput
): DistributeAcrossChaptersResult {
  const n = Math.floor(Number(input.chapterCount))
  const total = Math.floor(Number(input.targetTotal))
  const minVal = Math.floor(Number(input.minPerChapter))
  const maxVal = Math.floor(Number(input.maxPerChapter))
  const rng = typeof input.rng === 'function' ? input.rng : Math.random

  if (!Number.isFinite(n) || n < 1) {
    return {
      ok: false,
      error: 'At least 1 chapter is required to distribute counts.',
      minPossible: 0,
      maxPossible: 0,
    }
  }

  if (!Number.isFinite(total) || total < 0) {
    return {
      ok: false,
      error: 'Total sum must be a non-negative integer.',
      minPossible: 0,
      maxPossible: 0,
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal < 0 || maxVal < 0) {
    return {
      ok: false,
      error: 'Min and Max per chapter must be non-negative integers.',
      minPossible: 0,
      maxPossible: 0,
    }
  }

  if (minVal > maxVal) {
    return {
      ok: false,
      error: `Min per chapter (${minVal.toLocaleString()}) cannot exceed Max per chapter (${maxVal.toLocaleString()}).`,
      minPossible: n * minVal,
      maxPossible: n * maxVal,
    }
  }

  const minPossible = n * minVal
  const maxPossible = n * maxVal

  if (total < minPossible) {
    return {
      ok: false,
      error: `Target ${total.toLocaleString()} is too low for ${n} chapters with min ${minVal.toLocaleString()}. Minimum possible total is ${minPossible.toLocaleString()}.`,
      minPossible,
      maxPossible,
    }
  }

  if (total > maxPossible) {
    return {
      ok: false,
      error: `Target ${total.toLocaleString()} exceeds max capacity for ${n} chapters with max ${maxVal.toLocaleString()}. Maximum possible total is ${maxPossible.toLocaleString()}.`,
      minPossible,
      maxPossible,
    }
  }

  // Step 1: Start from a mathematically valid baseline inside [minVal, maxVal] summing exactly to `total`
  const remaining = total - minPossible
  const baseAdd = Math.floor(remaining / n)
  const extraOnes = remaining % n
  const values: number[] = Array.from({ length: n }, (_, i) => minVal + baseAdd + (i < extraOnes ? 1 : 0))

  // Step 2: Randomize aggressively using bounded pairwise transfers so every chapter
  // gets genuinely varied random values across [minVal, maxVal] (never clustered at the mean)
  const hasRoomToVary = n > 1 && minVal < maxVal && total > minPossible && total < maxPossible
  if (hasRoomToVary) {
    const rounds = Math.max(n * 10, 50)
    for (let r = 0; r < rounds; r++) {
      const a = Math.floor(Math.max(0, Math.min(0.999999, rng())) * n)
      let b = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (n - 1))
      if (b >= a) b += 1

      const maxGive = Math.min(values[a] - minVal, maxVal - values[b])
      if (maxGive <= 0) continue

      const maxStep = Math.max(1, Math.ceil(maxGive * 0.55))
      const transfer = 1 + Math.floor(Math.max(0, Math.min(0.999999, rng())) * maxStep)
      values[a] -= transfer
      values[b] += transfer
    }

    // Step 3: Anti-duplicate pass so chapters don't end up with identical counts when space permits
    const usedCounts = new Map<number, number>()
    for (const v of values) usedCounts.set(v, (usedCounts.get(v) || 0) + 1)

    for (let i = 0; i < n; i++) {
      if ((usedCounts.get(values[i]) || 0) <= 1) continue
      for (let j = 0; j < n; j++) {
        if (i === j) continue
        const maxGive = Math.min(values[i] - minVal, maxVal - values[j])
        const maxTake = Math.min(values[j] - minVal, maxVal - values[i])
        const maxStep = Math.max(maxGive, maxTake)
        if (maxStep <= 0) continue

        let resolved = false
        for (let step = 1; step <= Math.min(maxStep, 25); step++) {
          const candidates: Array<[number, number]> = []
          if (step <= maxGive) candidates.push([values[i] - step, values[j] + step])
          if (step <= maxTake) candidates.push([values[i] + step, values[j] - step])

          for (const [nextI, nextJ] of candidates) {
            if (nextI === nextJ) continue
            if (!usedCounts.has(nextI) && !usedCounts.has(nextJ)) {
              usedCounts.set(values[i], (usedCounts.get(values[i]) || 1) - 1)
              usedCounts.set(values[j], (usedCounts.get(values[j]) || 1) - 1)
              if (usedCounts.get(values[i]) === 0) usedCounts.delete(values[i])
              if (usedCounts.get(values[j]) === 0) usedCounts.delete(values[j])
              values[i] = nextI
              values[j] = nextJ
              usedCounts.set(nextI, (usedCounts.get(nextI) || 0) + 1)
              usedCounts.set(nextJ, (usedCounts.get(nextJ) || 0) + 1)
              resolved = true
              break
            }
          }
          if (resolved) break
        }
        if (resolved) break
      }
    }
  }

  // Fisher-Yates shuffle to eliminate any first-vs-last slot ordering bias
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1))
    const tmp = values[i]
    values[i] = values[j]
    values[j] = tmp
  }

  // Guarantee exact sum and bounds in case of floating edge rounding
  const actualSum = values.reduce((acc, v) => acc + v, 0)
  let diff = total - actualSum
  if (diff !== 0) {
    for (let i = 0; i < values.length && diff !== 0; i++) {
      if (diff > 0 && values[i] < maxVal) {
        const room = maxVal - values[i]
        const step = Math.min(room, diff)
        values[i] += step
        diff -= step
      } else if (diff < 0 && values[i] > minVal) {
        const room = values[i] - minVal
        const step = Math.min(room, -diff)
        values[i] -= step
        diff += step
      }
    }
  }

  let actualMin = values[0]
  let actualMax = values[0]
  for (const val of values) {
    if (val < actualMin) actualMin = val
    if (val > actualMax) actualMax = val
  }

  return {
    ok: true,
    values,
    total: values.reduce((acc, v) => acc + v, 0),
    min: actualMin,
    max: actualMax,
  }
}
