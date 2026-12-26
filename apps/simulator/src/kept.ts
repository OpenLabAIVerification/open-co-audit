import { type Exercise, readExercise } from '@open-co-audit/engine'

const KEY = 'open-co-audit/exercise'
/** What this tab wrote last. A tab whose game stands still must not overwrite the one played in another. */
let written = ''

/** The one exercise this browser keeps, and the only thing the page stores. `wrong` says why one that is there cannot be opened. */
export function kept(): { last: Exercise | null; wrong: string } {
  let text: string | null = null
  try {
    text = localStorage.getItem(KEY)
  } catch { /* The browser forbids it. */ }
  try {
    return { last: text === null ? null : readExercise(text), wrong: '' }
  } catch (error) {
    return { last: null, wrong: (error as Error).message }
  }
}

/** False when the browser refuses. `anew` when the player starts or opens an exercise: it takes the place of whatever another tab kept. */
export function keep(exercise: Exercise, anew: boolean): boolean {
  const text = JSON.stringify(exercise)
  try {
    if (text === written && !anew) return true
    written = ''
    localStorage.setItem(KEY, text)
    written = text
    return true
  } catch {
    return false
  }
}

/** Drops the exercise the player was shown, unless another tab has put a different one in its place since. */
export function forget(shown: Exercise) {
  if (JSON.stringify(kept().last) !== JSON.stringify(shown)) return
  written = ''
  localStorage.removeItem(KEY)
}

export function download(name: string, content: object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const saveFile = (exercise: Exercise) => download(`co-audit-exercise-day-${Math.floor(exercise.reached.tick / 24)}.json`, exercise)
