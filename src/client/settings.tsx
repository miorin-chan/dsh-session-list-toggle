import { IconEyeOffOutlineMedium, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { KnobRow, KnobsPanel } from '@miorin/dsh-plugin-knobs-ui'
import { useSyncExternalStore } from 'react'
import type { HideListPreference } from './hide-list.js'

// @deepseek-ai/dsh-client-ui-plugin-manager 0.2.2-rc.5, lib/types/client/slot-contract.d.ts: plugins.bundle.config.
// @deepseek-ai/dsh-client-ui-settings 0.2.2-rc.5, src/client/contract/slots.ts: settings.general.item.
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'plugins.bundle.config': {
      kind: 'keyed'
      scope: 'root'
      owner: { readonly view: 'summary' | 'page' }
    }
    'settings.general.item': {
      kind: 'list'
      scope: 'root'
      owner: { children?: never }
    }
  }
}

export const PACKAGE_NAME = '@miorin/dsh-session-list-toggle'

// @deepseek-ai/dsh-client-ui-settings-general 0.2.3-alpha.4, src/client/DeveloperToolsRow.module.css: row, title, description.
export const GENERAL_ROW_STYLE = `
  :where(.dsh-slt-general-row) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    padding: 16px 0;
    border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  }
  .dsh-slt-general-row-text {
    flex: 1;
    min-width: 0;
  }
  .dsh-slt-general-row-title {
    font-size: 14px;
    line-height: 20px;
    color: var(--dsw-alias-label-primary);
    cursor: pointer;
  }
  .dsh-slt-general-row-description {
    margin-top: 4px;
    font-size: 12px;
    line-height: 18px;
    color: var(--dsw-alias-label-secondary);
  }
`

export function PluginDetailSettings({ view, hideList, t }: {
  view: 'summary' | 'page'
  hideList: HideListPreference
  t: TranslateNS<'dsh-session-list-toggle'>
}) {
  const enabled = useSyncExternalStore(hideList.subscribe, hideList.getSnapshot)
  if (view !== 'page') return null
  const label = t('hideList')
  return (
    <KnobsPanel
      scope={PACKAGE_NAME}
      heading={t('settingsSection')}
      data-dsh-session-list-toggle-settings=""
    >
      <KnobRow
        data-dsh-session-list-toggle-hide-setting=""
        icon={<IconEyeOffOutlineMedium size={16} />}
        title={label}
        onTitleClick={() => { hideList.setEnabled(!enabled) }}
        description={t('hideListHint')}
        control={<Switch checked={enabled} onChange={next => { hideList.setEnabled(next) }} label={label} />}
      />
    </KnobsPanel>
  )
}

export function GeneralSettingsRow({ hideList, t }: {
  hideList: HideListPreference
  t: TranslateNS<'dsh-session-list-toggle'>
}) {
  const enabled = useSyncExternalStore(hideList.subscribe, hideList.getSnapshot)
  const label = t('hideList')
  return (
    <div className="dsh-slt-general-row" data-dsh-session-list-toggle-general-row="">
      <style>{GENERAL_ROW_STYLE}</style>
      <div className="dsh-slt-general-row-text">
        <div
          className="dsh-slt-general-row-title"
          onClick={() => { hideList.setEnabled(!enabled) }}
        >
          {label}
        </div>
        <div className="dsh-slt-general-row-description">{t('hideListHint')}</div>
      </div>
      <Switch checked={enabled} onChange={next => { hideList.setEnabled(next) }} label={label} />
    </div>
  )
}
