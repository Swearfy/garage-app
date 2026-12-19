import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { TopBar } from '../components/ui'
import { buildBackup, backupFileName, restoreBackup } from '../lib/export'
import { canPickFolder, forgetVaultFolder, pickVaultFolder, reconnectVaultFolder, rescanVault, vaultFolder, vaultZip } from '../lib/vault'
import { today } from '../db'
import { enterDemo, exitDemo, inDemo } from '../lib/demoMode'
import { hasPersonal } from '../lib/personal'
import { CURRENCIES, LANGS, currency, lang, saveLangSettings } from '../i18n'
import { loadSettings, saveSettings, type Settings, type ThemeChoice, type TextSize } from '../settings'
import { tr } from '../i18n'
import { syncNotifications } from '../lib/remindersNotify'
import { setOwnerAlerts, useMutedOwners, useOwners } from '../lib/owners'
import { CurrencySettings } from '../components/CurrencySettings'
import { PickerList, Sheet } from '../components/inplace'
import { IconTile, type Tint } from '../components/IconTile'
import { Icon, type IconName } from '../components/Icon'

// Mark: Anya's darker set (DESIGN-SYSTEM.md, Themes). Swatch = [background, accent].
const themes: { value: ThemeChoice; label: string; sw: [string, string] }[] = [
  { value: 'ink', label: tr('Ink'), sw: ['#15131D', '#A99FD6'] },
  { value: 'burgundy', label: tr('Burgundy'), sw: ['#170F12', '#C994A6'] },
  { value: 'graphite', label: tr('Graphite'), sw: ['#101616', '#86BDB3'] },
  { value: 'charcoal', label: tr('Charcoal'), sw: ['#171513', '#D4AE74'] },
  { value: 'moss', label: tr('Moss'), sw: ['#131610', '#A9C08D'] },
  { value: 'paper', label: tr('Warm paper (light)'), sw: ['#F4F3EF', '#E6B85C'] },
  { value: 'phone', label: tr('Match my phone'), sw: ['#000000', '#F4F3EF'] },
]
const dark = (v: ThemeChoice) => v !== 'paper' && v !== 'phone'
const sizes: { value: TextSize; label: string }[] = [
  { value: 'normal', label: tr('Normal') },
  { value: 'large', label: tr('Large') },
  { value: 'larger', label: tr('Larger') },
]

export function SettingsPage() {
  const [s, setS] = useState<Settings>(loadSettings)
  const owners = useOwners(), muted = useMutedOwners()
  const [backupMsg, setBackupMsg] = useState('')
  const [sheet, setSheet] = useState<null | 'look' | 'lang' | 'money' | 'distance' | 'alerts' | 'folder' | 'export'>(null)
  async function download() {
    setBackupMsg('Making the backup…')
    const blob = await buildBackup()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = backupFileName()
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    setBackupMsg(tr("Backup made: {file} ({kb} KB). If nothing downloaded, this screen can't save files; use the app on your phone or PC.", { file: a.download, kb: Math.round(blob.size / 1024) }))
  }
  // Anya S8: an install entry only when the browser offers it; no banners.
  const [install, setInstall] = useState<{ prompt: () => Promise<void> } | null>(null)
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setInstall(e as unknown as { prompt: () => Promise<void> }) }
    addEventListener('beforeinstallprompt', on)
    return () => removeEventListener('beforeinstallprompt', on)
  }, [])
  const update = (next: Settings) => { setS(next); saveSettings(next) }
  // Mark: Obsidian-style vault
  const [vault, setVault] = useState<{ name: string; ok: boolean } | undefined>()
  const [vaultMsg, setVaultMsg] = useState('')
  useEffect(() => { void vaultFolder().then(setVault) }, [])
  function save(blob: Blob, name: string) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }

  const themeName = themes.find((t) => t.value === s.theme)?.label ?? ''
  const sizeName = sizes.find((t) => t.value === s.textSize)?.label ?? ''
  const pick = 'flex-1 flex items-center justify-center min-h-11 px-3 rounded-md font-bold cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary'

  return (
    <>
      <TopBar title={tr('Settings')} back="/" />
      <div className="px-4 flex flex-col gap-5 pb-6">
        {/* Final look (Anya 00:25): the five dark looks as swatches first. */}
        <section aria-labelledby="g-theme">
          <h2 id="g-theme" className="section-label uppercase tracking-wide text-sm mb-2">{tr('Theme')}</h2>
          <div role="radiogroup" aria-labelledby="g-theme" className="grid grid-cols-5 gap-2">
            {themes.filter((t) => dark(t.value)).map((t) => (
              <label key={t.value} className={`flex flex-col gap-2 p-1.5 rounded-lg cursor-pointer border-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${s.theme === t.value ? 'border-primary' : 'border-transparent bg-base-200'}`}>
                <input type="radio" name="theme" className="sr-only" checked={s.theme === t.value} onChange={() => update({ ...s, theme: t.value })} />
                <span aria-hidden className="flex h-10 rounded-md overflow-hidden"><span className="flex-[2]" style={{ background: t.sw[0] }} /><span className="flex-1" style={{ background: t.sw[1] }} /></span>
                <span className="text-xs font-bold text-base-content truncate text-center">{t.label}</span>
              </label>
            ))}
          </div>
        </section>

        <ul className="rounded-lg bg-base-200 divide-y divide-neutral">
          <SetRow icon="palette" tint="violet" label={tr('Look')} value={`${themeName} · ${sizeName}`} onClick={() => setSheet('look')} />
          <SetRow icon="language" tint="blue" label={tr('Language')} value={LANGS.find((l) => l.value === lang)?.label ?? ''} onClick={() => setSheet('lang')} />
          <SetRow icon="pound" tint="green" label={tr('Money')} value={CURRENCIES.find((c) => c.value === currency)?.label ?? ''} onClick={() => setSheet('money')} />
          <SetRow icon="straighten" tint="teal" label={tr('Distance')} value={tr('Miles or km, per vehicle')} onClick={() => setSheet('distance')} />
          <SetRow icon="bell" tint="amber" label={tr('Reminders on this phone')} value={owners.length ? tr('{n} of {total} people', { n: owners.length - muted.length, total: owners.length }) : tr('On')} onClick={() => setSheet('alerts')} />
          <SetRow icon="folderOpen" tint="orange" label={tr('Back up to a folder')} value={vault ? vault.name : tr('Not set')} onClick={() => setSheet('folder')} />
          {hasPersonal && <li><Link to="/import" className="w-full min-h-14 flex items-center gap-3 px-3 py-2"><IconTile name="note" tint="grey" size={36} /><span className="flex-1 text-strong">{tr('Bring in my notes')}</span><Icon name="chevron" className="text-muted" /></Link></li>}
        </ul>

        <div className="flex flex-col gap-3">
          <button type="button" className="btn btn-primary w-full" onClick={() => setSheet('export')}><Icon name="download" />{tr('Export my data')}</button>
          {inDemo
            ? <button type="button" className="btn btn-tonal w-full" onClick={exitDemo}>{tr('Exit demo')}</button>
            : <button type="button" className="btn btn-tonal w-full" onClick={enterDemo}><Icon name="play" />{tr('Try demo mode')}</button>}
          <p role="status" className="text-sm">{backupMsg}</p>
        </div>

        <section aria-labelledby="g-about" className="text-sm text-muted">
          <h2 id="g-about" className="sr-only">{tr('About')}</h2>
          <p className="mb-1">{tr('Everything stays on this device. Nothing is sent anywhere unless you make a backup or choose a notes folder.')}</p>
          <p>{tr('Version')} {__APP_BUILD__}</p>
          {install && <button type="button" className="btn btn-tonal min-h-11 mt-3" onClick={() => { void install.prompt(); setInstall(null) }}>{tr('Install on this phone')}</button>}
        </section>
      </div>

      <Sheet open={sheet === 'look'} title={tr('Look')} onClose={() => setSheet(null)}>
        <p className="text-sm text-muted mb-2">{tr('Text size')}</p>
        <div role="radiogroup" aria-label={tr('Text size')} className="flex gap-1 p-1 rounded-lg bg-base-300 mb-5">
          {sizes.map((t) => (
            <label key={t.value} className={`${pick} ${s.textSize === t.value ? 'bg-[var(--nav-pill)] text-strong' : 'text-muted'}`}>
              <input type="radio" name="size" className="sr-only" checked={s.textSize === t.value} onChange={() => update({ ...s, textSize: t.value })} />{t.label}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted mb-2">{tr('More looks')}</p>
        <ul className="divide-y divide-neutral">
          {themes.filter((t) => !dark(t.value)).map((t) => (
            <li key={t.value}><label className="flex items-center gap-3 min-h-12 cursor-pointer">
              <input type="radio" name="theme2" className="radio radio-primary" checked={s.theme === t.value} onChange={() => update({ ...s, theme: t.value })} />
              <span aria-hidden className="inline-flex w-9 h-6 rounded-md overflow-hidden border border-neutral shrink-0"><span className="flex-1" style={{ background: t.sw[0] }} /><span className="flex-1" style={{ background: t.sw[1] }} /></span>
              {t.label}
            </label></li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'lang'} title={tr('Language')} onClose={() => setSheet(null)}>
        <PickerList options={LANGS} value={lang} onPick={(v) => saveLangSettings({ lang: v })} />
        <p className="text-sm text-muted mt-3">{tr('Changes words, dates and numbers. The app restarts.')}</p>
      </Sheet>

      <Sheet open={sheet === 'money'} title={tr('Money')} onClose={() => setSheet(null)}>
        <PickerList options={CURRENCIES} value={currency} onPick={(v) => saveLangSettings({ currency: v })} />
        <p className="text-sm text-muted mt-3 mb-4">{tr('Your main money. Spending totals are shown in it.')}</p>
        <CurrencySettings />
      </Sheet>

      <Sheet open={sheet === 'distance'} title={tr('Distance')} onClose={() => setSheet(null)}>
        <p className="mb-2">{tr('Each vehicle keeps its own miles or km, so a UK car and a European bike can sit side by side.')}</p>
        <p className="text-muted">{tr('To change one, open the vehicle and use ⋯ > km or miles. Readings already saved are converted.')}</p>
      </Sheet>

      <Sheet open={sheet === 'alerts'} title={tr('Reminders on this phone')} onClose={() => setSheet(null)}>
        <p className="mb-3">{tr('Phone alerts come with the Android app: 9 am, a set number of days before and on the day.')}</p>
        {owners.length > 0 && (
          <ul className="grid gap-2 mb-3">
            {owners.map((o) => (
              <li key={o}><label className="flex items-center gap-3 min-h-11 cursor-pointer">
                <input type="checkbox" className="toggle toggle-primary" checked={!muted.includes(o)} onChange={(e) => { setOwnerAlerts(o, e.target.checked); void syncNotifications() }} />
                <span>{tr('Alert me for {name}\'s vehicles', { name: o })}</span>
              </label></li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">{tr('Your own vehicles always alert. Reminders still show in the app when alerts are off.')}</p>
      </Sheet>

      <Sheet open={sheet === 'folder'} title={tr('Back up to a folder')} onClose={() => setSheet(null)}>
        <p className="mb-3">{tr('Keeps a copy of everything as linked notes you can open in Obsidian: one note per vehicle, project, job and tool, with your photos. Your own writing under "My notes" is kept.')}</p>
        {canPickFolder() ? (
          vault ? (
            <>
              <p className="mb-3">{tr('Saving to')}{' '}<b>{vault.name}</b>{vault.ok ? '' : tr(". The browser needs your OK again.")}</p>
              <div className="flex flex-col gap-2">
                {!vault.ok && <button className="btn btn-primary" onClick={async () => setVault({ ...vault, ok: await reconnectVaultFolder() })}>{tr('Allow saving again')}</button>}
                {vault.ok && <button className="btn btn-tonal" onClick={async () => { setVaultMsg(tr('Reading your notes…')); setVaultMsg(await rescanVault()) }}>{tr('Read my edits from the folder')}</button>}
                <button className="btn btn-tonal" onClick={async () => { await forgetVaultFolder(); setVault(undefined); setVaultMsg(tr('Stopped. The notes already in the folder stay there.')) }}>{tr('Stop saving there')}</button>
              </div>
            </>
          ) : (
            <button className="btn btn-primary w-full" onClick={async () => {
              try { const name = await pickVaultFolder(); setVault({ name, ok: true }); setVaultMsg(tr('Saved your notes to {x}.', { x: name })) } catch { setVaultMsg(tr('No folder chosen.')) }
            }}>{tr('Choose a folder')}</button>
          )
        ) : <p className="text-sm text-muted">{tr('This browser can\'t save to a folder. Use Export my data instead; the Android app will save to a folder.')}</p>}
        <p role="status" className="mt-3">{vaultMsg}</p>
      </Sheet>

      <Sheet open={sheet === 'export'} title={tr('Export my data')} onClose={() => setSheet(null)}>
        <ul className="flex flex-col gap-2 mb-4">
          <li><button type="button" className="w-full rounded-lg bg-base-300 min-h-14 px-4 py-3 text-left" onClick={() => { setSheet(null); void download() }}>
            <span className="block font-bold text-strong">{tr('Backup (zip)')}</span><span className="text-sm text-muted">{tr('Everything, to restore later. Includes spreadsheet files (CSV) and your photos.')}</span></button></li>
          <li><button type="button" className="w-full rounded-lg bg-base-300 min-h-14 px-4 py-3 text-left" onClick={async () => { setSheet(null); setBackupMsg(tr('Making the notes…')); const z = await vaultZip(); save(z, `garage-notes-${today()}.zip`); setBackupMsg(tr('Notes made ({kb} KB).', { kb: Math.round(z.size / 1024) })) }}>
            <span className="block font-bold text-strong">{tr('Notes for Obsidian (zip)')}</span><span className="text-sm text-muted">{tr('Linked Markdown notes you can read anywhere.')}</span></button></li>
        </ul>
        <label className="btn btn-text px-0">
          {tr('Restore from backup')}
          <input type="file" accept=".zip,application/zip" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setSheet(null)
            try { setBackupMsg(await restoreBackup(f)) } catch (err) { setBackupMsg(err instanceof Error ? err.message : tr('Could not read that file.')) }
          }} />
        </label>
        <p className="text-sm text-muted">{tr('Restoring adds or updates items from the backup. Nothing else is deleted.')}</p>
      </Sheet>
    </>
  )
}

function SetRow({ icon, tint, label, value, onClick }: { icon: IconName; tint: Tint; label: string; value: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" className="w-full min-h-14 flex items-center gap-3 px-3 py-2 text-left" onClick={onClick}>
        <IconTile name={icon} tint={tint} size={36} />
        <span className="flex-1 min-w-0 text-strong">{label}</span>
        <span className="text-sm text-muted truncate max-w-[45%]">{value}</span>
        <Icon name="chevron" className="text-muted" />
      </button>
    </li>
  )
}
