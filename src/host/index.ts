import type { Context } from '@deepseek-ai/cordis'
import type { SettingsDescriptor } from '@deepseek-ai/dsh-settings'
// Inline the public schema constructors from @deepseek-ai/schemastery 3.21.1-alpha.1, src/index.ts.
import z from '@deepseek-ai/schemastery'
import { isListView, NEXT_LIST_VIEW } from '@miorin/dsh-session-list/preferences'

type PluginContext = Pick<Context, 'fiber' | 'inject'>

const ENTRY_ID = 'dsh-session-list-toggle'

export const Config = z.object({
  view: z.union(Object.keys(NEXT_LIST_VIEW).map(view => z.const(view))).default('all').volatile(),
})

function savedView({ user, value }: SettingsDescriptor) {
  if (!value || typeof value !== 'object' || !('view' in value) || !isListView(value.view)) return
  if (user === undefined || (user && typeof user === 'object' && !Array.isArray(user) && !Object.hasOwn(user, 'view'))) {
    return { state: 'inherited', value: value.view } as const
  }
  if (user && typeof user === 'object' && 'view' in user && user.view === value.view) {
    return { state: 'explicit', value: value.view } as const
  }
}

export function apply(ctx: PluginContext): void {
  ctx.inject(['settings'], (scope: Pick<Context, 'settings' | 'effect' | 'provide'>) => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
    let active = true
    function snapshot() {
      if (!active) return
      const row = scope.settings.describe({ redactSecrets: true }).find(row => row.ns === ENTRY_ID)
      const saved = row && savedView(row)
      if (saved) return { saved, revision: row.revision }
    }
    scope.provide(`atlas:@miorin/${ENTRY_ID}#default-view`, {
      version: 1,
      view: {
        read: () => snapshot()?.saved ?? { state: 'unavailable', reason: 'view' },
        async write(value: unknown) {
          if (!isListView(value)) throw new TypeError('Invalid list view')
          const row = snapshot()
          if (!row) throw new Error('List view unavailable')
          await scope.settings.update(ENTRY_ID, { view: value }, row.revision)
        },
      },
    })
    return () => { active = false }
  })
}
