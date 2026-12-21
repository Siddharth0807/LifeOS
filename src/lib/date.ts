import { addDays, format, parseISO, subDays } from 'date-fns'

export const DEFAULT_TIMEZONE = 'Asia/Kolkata'

/**
 * Returns today's date string (YYYY-MM-DD) in the given IANA timezone.
 */
export function getTodayKey(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(now)
}

/**
 * Returns the current hour (0-23) in the given IANA timezone.
 */
export function getCurrentHour(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hour12: false,
  })
  const raw = Number(formatter.format(now))
  return Number.isNaN(raw) ? now.getHours() : raw % 24
}

/**
 * Returns a time-based greeting in the user's timezone.
 */
export function getGreeting(timeZone: string = DEFAULT_TIMEZONE): string {
  const hour = getCurrentHour(timeZone)
  if (hour < 5) return 'Good late night'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  if (hour < 21) return 'Good evening'
  return 'Good night'
}

/**
 * Formats a human-readable current date string in the given timezone.
 */
export function formatDisplayDate(timeZone: string = DEFAULT_TIMEZONE, date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

/**
 * Formats a YYYY-MM-DD date key cleanly without timezone shifting.
 */
export function formatDateKey(dateKey: string, pattern: string = 'd MMM yyyy'): string {
  return format(parseISO(dateKey), pattern)
}

/**
 * Returns an array of the last `days` YYYY-MM-DD keys ending on `endDateKey`.
 */
export function getLastNDaysKeys(days: number, endDateKey: string = getTodayKey()): string[] {
  const end = parseISO(endDateKey)
  const keys: string[] = []
  for (let i = days - 1; i >= 0; i--) {
    keys.push(format(subDays(end, i), 'yyyy-MM-dd'))
  }
  return keys
}

/**
 * Shifts a YYYY-MM-DD date key by `delta` days.
 */
export function shiftDateKey(dateKey: string, delta: number): string {
  return format(addDays(parseISO(dateKey), delta), 'yyyy-MM-dd')
}

/**
 * Returns weekday index (0 = Sun ... 6 = Sat) for a YYYY-MM-DD key.
 */
export function getWeekdayForKey(dateKey: string): number {
  return parseISO(dateKey).getDay()
}

/**
 * Formats minutes as "2h 15m", "45m", or "0m".
 */
export function formatMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes))
  const hours = Math.floor(mins / 60)
  const rem = mins % 60
  if (hours === 0) return `${rem}m`
  if (rem === 0) return `${hours}h`
  return `${hours}h ${rem}m`
}

/**
 * Formats elapsed seconds as HH:MM:SS.
 */
export function formatElapsed(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':')
}

/**
 * Computes whether a date key is overdue relative to todayKey.
 */
export function isOverdueDate(dueDate: string | null, todayKey: string): boolean {
  if (!dueDate) return false
  return dueDate < todayKey
}

/**
 * Extracts YYYY-MM-DD from an ISO timestamp in the given timezone.
 */
export function isoToDateKey(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  return getTodayKey(timeZone, new Date(iso))
}

/**
 * Computes current and best habit streaks strictly from logged completions.
 * Missed days NEVER count as completed.
 */
export function calculateHabitStreaks(
  completedDateKeys: Set<string>,
  todayKey: string,
  frequency: 'daily' | 'weekdays' | 'weekends' | 'weekly' = 'daily',
): { current: number; best: number } {
  const isExpected = (key: string) => {
    const day = getWeekdayForKey(key)
    if (frequency === 'weekdays') return day >= 1 && day <= 5
    if (frequency === 'weekends') return day === 0 || day === 6
    return true
  }

  // Weekly habits: count consecutive weeks with at least 1 completion
  if (frequency === 'weekly') {
    const toWeekStart = (key: string) => {
      const d = parseISO(key)
      const offset = (d.getDay() + 6) % 7 // Monday = 0
      return format(subDays(d, offset), 'yyyy-MM-dd')
    }
    const weeks = new Set<string>()
    completedDateKeys.forEach((k) => weeks.add(toWeekStart(k)))
    const sortedWeeks = Array.from(weeks).sort()
    let best = 0
    let run = 0
    let prev: string | null = null
    for (const w of sortedWeeks) {
      if (prev && shiftDateKey(prev, 7) === w) {
        run += 1
      } else {
        run = 1
      }
      best = Math.max(best, run)
      prev = w
    }
    let current = 0
    let cursor = toWeekStart(todayKey)
    if (!weeks.has(cursor)) {
      cursor = shiftDateKey(cursor, -7)
    }
    while (weeks.has(cursor)) {
      current += 1
      cursor = shiftDateKey(cursor, -7)
    }
    return { current, best }
  }

  // Current streak: start from today if completed, otherwise allow today not yet logged
  // only if yesterday (or previous expected day) is completed. Never skip missed expected days.
  let current = 0
  let cursor = todayKey
  if (!completedDateKeys.has(cursor)) {
    cursor = shiftDateKey(cursor, -1)
    while (frequency !== 'daily' && !isExpected(cursor)) {
      cursor = shiftDateKey(cursor, -1)
    }
  }
  for (let guard = 0; guard < 1095; guard++) {
    if (!isExpected(cursor)) {
      cursor = shiftDateKey(cursor, -1)
      continue
    }
    if (completedDateKeys.has(cursor)) {
      current += 1
      cursor = shiftDateKey(cursor, -1)
    } else {
      break
    }
  }

  // Best streak over chronological completed dates
  const sorted = Array.from(completedDateKeys).sort()
  let best = 0
  if (sorted.length > 0) {
    let run = 0
    let scan = sorted[0]
    const last = sorted[sorted.length - 1]
    while (scan <= last) {
      if (!isExpected(scan)) {
        scan = shiftDateKey(scan, 1)
        continue
      }
      if (completedDateKeys.has(scan)) {
        run += 1
        best = Math.max(best, run)
      } else {
        run = 0
      }
      scan = shiftDateKey(scan, 1)
    }
  }

  return { current, best }
}
