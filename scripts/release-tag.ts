/**
 * Tags a release — only for a commit CI has passed (the Tag workflow, .github/workflows/tag.yml, runs this after CI
 * succeeds on main), and only when something since the last tag asked for one:
 *   - a commit with a `Release: <what this release is>` trailer (in its last paragraph, with Co-Authored-By), or
 *   - a new major version (scripts/version.ts, MAJORS).
 * The tag goes on the commit CI tested, so it carries everything since the last tag: a release commit whose CI
 * failed is tagged once the fix after it passes — never a tag, then a fix, then a second tag.
 *
 *   node --experimental-strip-types scripts/release-tag.ts <commit>                 # tag it if asked for, push it
 *   node --experimental-strip-types scripts/release-tag.ts <commit> --title "…"     # tag it with this title
 *   node --experimental-strip-types scripts/release-tag.ts <commit> --dry-run       # say what it would do
 *
 * The tag: annotated `v<version>` (the version from package.json at that commit), message
 * "Marksage <version> — <title> (<date>)." like the hand-made ones (`git tag -n1`). Dates in America/Sao_Paulo.
 * Implementation Context §56.
 */
import { execFileSync } from 'node:child_process'

export interface ReleaseCommit {
  hash: string
  subject: string
  /** Its `Release:` trailers, if any. */
  releases: string[]
}

export type ReleaseDecision = { tag: string; message: string } | { skip: string }

/** What to tag, from the facts — no git here, so it can be tested. */
export function releaseTag(d: {
  version: string
  /** The latest tag reachable from the commit (`v3.59.0`), if any. */
  previous: string | null
  /** The commits since `previous`, oldest first. */
  commits: ReleaseCommit[]
  /** Its commit date, `YYYY-MM-DD`. */
  date: string
  /** A title given by hand (the workflow's "Run workflow"): tags even without a trailer. */
  title?: string
  /** Tags already on the commit or on a later one: nothing to do. */
  existing: string[]
}): ReleaseDecision {
  const tag = `v${d.version}`
  if (d.existing.includes(tag)) return { skip: `${tag} already exists` }
  if (d.existing.length) return { skip: `a later version is already tagged (${d.existing.join(', ')})` }
  const major = (v: string | null) => (v ? Number(v.replace(/^v/, '').split('.')[0]) : 0)
  const titles = d.title?.trim() ? [d.title.trim()] : d.commits.flatMap((c) => c.releases.map((r) => r.trim()).filter(Boolean))
  if (!titles.length && major(d.version) > major(d.previous)) titles.push(`Marksage ${major(d.version)}`)
  if (!titles.length) return { skip: `nothing since ${d.previous ?? 'the first commit'} asked for a release (no "Release:" trailer, no new major)` }
  const what = [...new Set(titles)].join('; ').replace(/\.$/, '')
  return { tag, message: `Marksage ${d.version} — ${what} (${d.date}).` }
}

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const SEP = '\u001f'
const END = '\u001e'

/** The facts for `commit`, from git. */
export function factsAt(commit: string) {
  const version = JSON.parse(git('show', `${commit}:package.json`)).version as string
  let previous: string | null = null
  try {
    previous = git('describe', '--tags', '--abbrev=0', commit)
  } catch {
    previous = null
  }
  const range = previous ? `${previous}..${commit}` : commit
  const log = git('log', '--reverse', `--format=%h${SEP}%s${SEP}%(trailers:key=Release,valueonly,separator=${SEP})${END}`, range)
  const commits = log
    .split(END)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [hash, subject, ...releases] = r.split(SEP)
      return { hash, subject, releases: releases.filter(Boolean) }
    })
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(git('show', '-s', '--format=%cI', commit)))
  // Tags on this commit or after it (a newer CI run finished first): this one is covered already.
  const existing = git('tag', '--contains', commit).split('\n').filter(Boolean)
  return { version, previous, commits, date, existing }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const commit = process.argv[2]
  if (!commit || commit.startsWith('--')) {
    console.error('usage: release-tag.ts <commit> [--title "…"] [--dry-run]')
    process.exit(2)
  }
  const flag = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined)
  const decision = releaseTag({ ...factsAt(commit), title: flag('--title') })
  if ('skip' in decision) {
    console.log(`No tag: ${decision.skip}.`)
  } else if (process.argv.includes('--dry-run')) {
    console.log(`Would tag ${commit} as ${decision.tag}: ${decision.message}`)
  } else {
    git('tag', '-a', decision.tag, commit, '-m', decision.message)
    git('push', 'origin', decision.tag)
    console.log(`Tagged ${commit} as ${decision.tag}: ${decision.message}`)
  }
}
