import { Cpu, PowerOff, Zap, type LucideIcon } from 'lucide-react'
import type { AssistMode } from '../assist/types'

// Shared by AssistToggle and the start screen's demo (HomeDemo) — components can't export these (fast refresh).

export const ASSIST_OPTIONS: { id: AssistMode; icon: LucideIcon; disabled?: boolean }[] = [
  { id: 'off', icon: PowerOff },
  { id: 'heuristics', icon: Zap },
  { id: 'model', icon: Cpu },
]

export function assistButtonClass({ warn, active, open, compact }: { warn: boolean; active: boolean; open: boolean; compact: boolean }): string {
  return `press group relative inline-flex items-center gap-1.5 rounded-md border ${compact ? 'h-9 w-9 justify-center' : 'h-8 px-2'} text-xs font-medium transition-colors ${
    warn
      ? 'border-amber-500 text-amber-700 hover:bg-amber-500/5 dark:border-amber-400 dark:text-amber-300'
      : active || open
      ? 'border-accent text-accent hover:bg-accent/5 dark:border-dark-accent dark:text-dark-accent dark:hover:bg-dark-accent/10'
      : 'border-line text-ink hover:border-accent hover:text-accent dark:border-dark-line dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent'
  } bg-surface dark:bg-dark-surface-soft`
}
