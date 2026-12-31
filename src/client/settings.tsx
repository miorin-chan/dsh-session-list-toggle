import { IconEyeOffOutlineMedium, IconPanelLeftOutlineMedium, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { KnobRow, KnobsPanel, useKnobConfigForm, useKnobField } from '@miorin/dsh-plugin-knobs-ui'
import { useId, useSyncExternalStore } from 'react'
import type { ListPreferences, Mode } from './preferences.js'

// @deepseek-ai/dsh-client-ui-plugin-manager 0.2.2-rc.5, lib/types/client/slot-contract.d.ts: plugins.bundle.config.
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'plugins.bundle.config': {
      kind: 'keyed'
      scope: 'root'
      owner: { readonly view: 'summary' | 'page' }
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

interface SettingsProps {
  preferences: ListPreferences
  t: TranslateNS<'dsh-session-list-toggle'>
}

function DefaultViewSetting({ preferences, t }: SettingsProps) {
  const id = useId()
  const { profile, form } = preferences
  const { status } = useKnobConfigForm(form)
  const { view: saved } = useSyncExternalStore(profile.subscribe, profile.getSnapshot)
  const field = useKnobField<Mode>({
    value: saved,
    status: !profile.isReady() && status === 'ready' ? 'loading' : status,
    writable: profile.isWritable(),
    save: next => profile.set('view', next),
  })
  const hidden = useSyncExternalStore(preferences.subscribe, preferences.isHidden)
  const description = hidden ? `${t('defaultHint')} ${t('hiddenHint')}` : t('defaultHint')
  const control = (
    <SegmentedControl<Mode> id={id} className="dsh-slt-views" label={t('listDefaultView')}
      value={field.committed} disabled={field.disabled}
      options={[
        { value: 'all', label: t('all'), title: t('show') },
        { value: 'collapsed', label: t('collapsed'), title: t('hide') },
        { value: 'attention', label: t('modeAttention'), title: t('attention') },
      ]}
      onChange={next => { void field.commit(next) }}
    />
  )
  return <KnobRow data-dsh-default-view="" icon={<IconPanelLeftOutlineMedium size={16} />} wrap="wide"
    title={t('defaultView')} description={description} control={control}
    aria-busy={field.busy || undefined} feedback={field.rowFeedback(t, `${id}-status`)} />
}

export function PluginDetailSettings({ view, preferences, t }: SettingsProps & { view: 'summary' | 'page' }) {
  const enabled = useSyncExternalStore(preferences.subscribe, preferences.isHidden)
  if (view !== 'page') return null
  const label = t('hideList')
  return (
    <KnobsPanel
      scope={PACKAGE_NAME}
      heading={t('settingsSection')}
      styles={VIEW_STYLE}
      data-dsh-session-list-toggle-settings=""
    >
      <DefaultViewSetting preferences={preferences} t={t} />
      <KnobRow
        data-dsh-session-list-toggle-hide-setting=""
        icon={<IconEyeOffOutlineMedium size={16} />}
        title={label}
        onTitleClick={() => { preferences.setHidden(!enabled) }}
        description={`${t('hideListHint')} ${t('localOnly')}`}
        control={<Switch checked={enabled} onChange={next => { preferences.setHidden(next) }} label={label} />}
      />
    </KnobsPanel>
  )
}
