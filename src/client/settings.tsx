import { IconEyeOffOutlineMedium, IconPanelLeftOutlineMedium, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { KnobRow, KnobsPanel } from '@miorin/dsh-plugin-knobs-ui'
import { useId, useState, useSyncExternalStore } from 'react'
import type { ListPreferences, Mode } from './preferences.js'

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

const VIEW_STYLE = `
  .dsh-slt-views {
    grid-auto-columns: minmax(0, 1fr);
    min-width: 0;
    max-width: 100%;
  }
  .dsh-slt-views [role='tab'] {
    min-width: 0;
    min-height: 28px;
    height: auto;
    padding-inline: 8px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
`

// @deepseek-ai/dsh-client-ui-settings-general 0.3.0-rc.4, src/client/DeveloperToolsRow.module.css: row, title, description.
const GENERAL_ROW_STYLE = `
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
  }
  [data-dsh-session-list-toggle-general-row] .dsh-slt-general-row-title { cursor: pointer; }
  .dsh-slt-general-row-description {
    margin-top: 4px;
    font-size: 12px;
    line-height: 18px;
    color: var(--dsw-alias-label-secondary);
  }
  .dsh-slt-general-row[data-dsh-default-view] {
    flex-wrap: wrap;
    row-gap: 10px;
  }
  .dsh-slt-general-row[data-dsh-default-view] .dsh-slt-general-row-text { flex-basis: 200px; }
  .dsh-slt-general-row [role='alert'] { color: var(--dsw-alias-state-error-primary); }
`

interface SettingsProps {
  preferences: ListPreferences
  t: TranslateNS<'dsh-session-list-toggle'>
}

function DefaultViewSetting({ preferences, t, general = false }: SettingsProps & { general?: boolean }) {
  const id = useId()
  const view = useSyncExternalStore(preferences.subscribe, preferences.defaultView)
  const hidden = useSyncExternalStore(preferences.subscribe, preferences.isHidden)
  const [failed, setFailed] = useState(false)
  const title = t(general ? 'listDefaultView' : 'defaultView')
  const description = hidden ? `${t('defaultHint')} ${t('hiddenHint')}` : t('defaultHint')
  const control = (
    <SegmentedControl<Mode> id={id} className="dsh-slt-views" label={t('listDefaultView')} value={view}
      options={[
        { value: 'all', label: t('all'), title: t('show') },
        { value: 'collapsed', label: t('collapsed'), title: t('hide') },
        { value: 'attention', label: t('modeAttention'), title: t('attention') },
      ]}
      onChange={next => setFailed(!preferences.saveDefaultView(next))}
    />
  )
  if (general) return (
    <div className="dsh-slt-general-row" data-dsh-default-view="">
      <div className="dsh-slt-general-row-text">
        <div className="dsh-slt-general-row-title">{title}</div>
        <div className="dsh-slt-general-row-description">{description}</div>
        {failed && <div role="alert" className="dsh-slt-general-row-description">{t('saveFailed')}</div>}
      </div>
      {control}
    </div>
  )
  return <KnobRow data-dsh-default-view="" icon={<IconPanelLeftOutlineMedium size={16} />} wrap="wide"
    title={title} description={description} control={control}
    feedback={failed ? { id: `${id}-error`, text: t('saveFailed'), tone: 'alert' } : undefined} />
}

export function PluginDetailSettings({ view, preferences, t }: SettingsProps & { view: 'summary' | 'page' }) {
  const enabled = useSyncExternalStore(preferences.subscribe, preferences.isHidden)
  if (view !== 'page') return null
  const label = t('hideList')
  return (
    <KnobsPanel
      scope={PACKAGE_NAME}
      heading={t('settingsSection')}
      note={t('localOnly')}
      styles={VIEW_STYLE}
      data-dsh-session-list-toggle-settings=""
    >
      <DefaultViewSetting preferences={preferences} t={t} />
      <KnobRow
        data-dsh-session-list-toggle-hide-setting=""
        icon={<IconEyeOffOutlineMedium size={16} />}
        title={label}
        onTitleClick={() => { preferences.setHidden(!enabled) }}
        description={t('hideListHint')}
        control={<Switch checked={enabled} onChange={next => { preferences.setHidden(next) }} label={label} />}
      />
    </KnobsPanel>
  )
}

export function GeneralSettings({ preferences, t }: SettingsProps) {
  const enabled = useSyncExternalStore(preferences.subscribe, preferences.isHidden)
  const label = t('hideList')
  return <>
    <style>{GENERAL_ROW_STYLE + VIEW_STYLE}</style>
    <DefaultViewSetting preferences={preferences} t={t} general />
    <div className="dsh-slt-general-row" data-dsh-session-list-toggle-general-row="">
      <div className="dsh-slt-general-row-text">
        <div
          className="dsh-slt-general-row-title"
          onClick={() => { preferences.setHidden(!enabled) }}
        >
          {label}
        </div>
        <div className="dsh-slt-general-row-description">{t('hideListHint')}</div>
      </div>
      <Switch checked={enabled} onChange={next => { preferences.setHidden(next) }} label={label} />
    </div>
  </>
}
