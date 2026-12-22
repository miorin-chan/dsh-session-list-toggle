import { click, completeSession, fixtureText, moveAway, newSessionButton, q as query, renameSession, sessionRow, type Pilot } from '@miorin/dsh-plugin-shots'

const toggle = '[data-dsh-session-list-toggle]'
const button = query(toggle)
const list = query('[data-sidebar-list-area]')
const finder = `(${button})?.closest('[data-sidebar-workspace-header]')?.parentElement ?? null`

export default {
  locales: ['zh', 'en'],
  scenes: [{
    id: 'main',
    async capture(page, { locale, pick }) {
      const idleTitle = pick('整理截图说明', 'Tidy screenshot captions')
      const idle = sessionRow(idleTitle)
      const blank = sessionRow(fixtureText(locale).newSession)
      await page.waitFor(`(${button})?.dataset.mode === 'attention'`)
      await completeSession(page, undefined, locale)
      await renameSession(page, idleTitle, locale)
      await click(page, newSessionButton(locale))
      await page.waitFor(`(${blank})?.getAttribute('aria-selected') === 'true'`)
      // Exercise the complete disclosure cycle, including actual hiding of the list.
      await click(page, button)
      const all = await page.waitFor(`(() => {
        const button = ${button}
        const row = ${idle}
        if (button?.dataset.mode !== 'all' || !row) return false
        return { mode: button.dataset.mode, description: button.getAttribute('aria-description'), idle: row.children[1].textContent }
      })()`)
      await click(page, button)
      const collapsed = await page.waitFor(`(() => {
        const button = ${button}
        if (button?.getAttribute('aria-expanded') !== 'false' || (${list})?.getClientRects().length) return false
        return { mode: button.dataset.mode, description: button.getAttribute('aria-description') }
      })()`)
      await click(page, button)
      await moveAway(page)
      const attention = await page.waitFor(`(() => {
        const button = ${button}
        const current = ${blank}
        const reveal = (${list})?.querySelector('[data-dsh-workspace-idle-toggle]')
        if (button?.dataset.mode !== 'attention' || (${idle}) || !current || !reveal?.getClientRects().length) return false
        return { mode: button.dataset.mode, description: button.getAttribute('aria-description'),
          title: button.querySelector('[data-dsh-session-list-title]').textContent,
          count: button.querySelector('[data-dsh-session-list-count]').textContent,
          current: current.innerText.trim(), reveal: reveal.innerText.trim() }
      })()`)
      return { finder, padding: 6, witness: { all, collapsed, attention } }
    },
  }],
} satisfies Pilot
