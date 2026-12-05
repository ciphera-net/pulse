import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cn } from '../cn'

// cn() runs tailwind-merge 3, which is made for Tailwind 4: there a bare `outline` is a width, so beside `outline-1`
// it is dropped. This app runs Tailwind 3, where `outline` is the outline's style, so the outline is then never drawn
// (the tiles of Search's Keywords by page never drew theirs). Such classes are written as a plain string, as WeekHeat does.

/** Every .tsx file under dir. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(path)
    return path.endsWith('.tsx') ? [path] : []
  })
}

describe('a bare outline through cn()', () => {
  it('is dropped beside an outline width, which is why such classes are plain strings', () => {
    expect(cn('outline outline-1')).toBe('outline-1')
  })

  it('is passed by no component', () => {
    const bad: string[] = []
    for (const file of [...sources('components'), ...sources('app')]) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (line.includes('cn(') && /['"`\s]outline['"`\s]/.test(line) && /\boutline-\d/.test(line)) bad.push(`${file}:${i + 1}`)
      })
    }
    expect(bad).toEqual([])
  })
})
