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

  return (
    <>
      <TopBar title={tr('Settings')} back="/" />
      <div className="px-4">

      <h2 id="g-look" className="section-label mt-6 mb-2 first:mt-2">{tr('Appearance')}</h2>
      <fieldset className="fieldset bg-base-200 rounded-box p-4 mb-4 min-w-0">
        <legend className="fieldset-legend text-lg">{tr('Look')}</legend>
        {/* Final look (Anya 00:25): the five dark looks as swatches first; Warm paper and Match my phone fold under "More looks". */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {themes.filter((t) => dark(t.value)).map((t) => (
          <label key={t.value} className={`flex flex-col gap-2 p-2 rounded-lg cursor-pointer border-2 ${s.theme === t.value ? 'border-primary' : 'border-transparent bg-base-300'}`}>
            <input type="radio" name="theme" className="sr-only" checked={s.theme === t.value}
              onChange={() => update({ ...s, theme: t.value })} />
            <span aria-hidden className="flex h-10 rounded-md overflow-hidden">
              <span className="flex-[2]" style={{ background: t.sw[0] }} /><span className="flex-1" style={{ background: t.sw[1] }} />
            </span>
            <span className="text-sm font-bold text-base-content truncate">{t.label}</span>
          </label>
        ))}
        </div>
        <details className="mt-2" open={!dark(s.theme)}>
          <summary className="min-h-12 flex items-center font-bold cursor-pointer">{tr('More looks')}</summary>
          {themes.filter((t) => !dark(t.value)).map((t) => (
          <label key={t.value} className="label min-h-12 gap-3 text-base-content text-base">
            <input type="radio" name="theme" className="radio radio-primary" checked={s.theme === t.value}
              onChange={() => update({ ...s, theme: t.value })} />
            <span aria-hidden className="inline-flex w-9 h-6 rounded-md overflow-hidden border border-neutral shrink-0">
              <span className="flex-1" style={{ background: t.sw[0] }} /><span className="flex-1" style={{ background: t.sw[1] }} />
            </span>
            <span className="whitespace-normal min-w-0">{t.label}</span>
          </label>
          ))}
        </details>
      </fieldset>

      <fieldset className="fieldset bg-base-200 rounded-box p-4">
        <legend className="fieldset-legend text-lg">{tr('Text size')}</legend>
        {sizes.map((t) => (
          <label key={t.value} className="label min-h-12 gap-3 text-base-content text-base">
            <input type="radio" name="size" className="radio radio-primary" checked={s.textSize === t.value}
              onChange={() => update({ ...s, textSize: t.value })} />
            {t.label}
          </label>
        ))}
      </fieldset>

      <h2 id="g-lang" className="section-label mt-6 mb-2 first:mt-2">{tr('Language and region')}</h2>
      {/* Mark: language and money (18 Dec). Segmented look, never join (spacing rule). */}
      {([['lang', tr('Language'), tr('Changes words, dates and numbers. The app restarts.'), LANGS, lang], ['currency', tr('Money'), tr('Your main money. Spending totals are shown in it.'), CURRENCIES, currency]] as const).map(([name, label, hint, opts, cur]) => (
        <fieldset key={name} className="fieldset bg-base-200 rounded-box p-4 mb-4 min-w-0">
          <legend className="fieldset-legend text-lg">{label}</legend>
          <div className="flex gap-1 p-1 rounded-2xl bg-base-300/50">
            {opts.map((o) => (
              <label key={o.value} className={`flex-1 flex items-center justify-center min-h-11 px-3 rounded-xl font-bold cursor-pointer text-base has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${cur === o.value ? 'bg-base-300 text-base-content' : 'text-muted'}`}>
                <input type="radio" name={name} className="sr-only" checked={cur === o.value}
                  onChange={() => saveLangSettings(name === 'lang' ? { lang: o.value as typeof lang } : { currency: o.value as typeof currency })} />
                {o.label}
              </label>
            ))}
          </div>
          <p className="text-sm text-muted mt-1">{hint}</p>
        </fieldset>
      ))}
      <CurrencySettings />
      {/* Fran: per-owner phone alerts. Shown only once a vehicle has an owner tag. Stored on this phone only. */}
      {owners.length > 0 && (
        <fieldset className="fieldset bg-base-200 rounded-box p-4 mb-4 min-w-0">
          <legend className="fieldset-legend text-lg">{tr('Alerts on this phone')}</legend>
          <ul className="grid gap-2">
            {owners.map((o) => (
              <li key={o}><label className="flex items-center gap-3 min-h-11 cursor-pointer">
                <input type="checkbox" className="toggle toggle-primary" checked={!muted.includes(o)}
                  onChange={(e) => { setOwnerAlerts(o, e.target.checked); void syncNotifications() }} />
                <span>{tr('Alert me for {name}\'s vehicles', { name: o })}</span>
              </label></li>
            ))}
          </ul>
          <p className="text-sm text-muted mt-1">{tr('Your own vehicles always alert. Reminders still show in the app when alerts are off.')}</p>
        </fieldset>
      )}
      <h2 id="g-data" className="section-label mt-6 mb-2 first:mt-2">{tr('Your data')}</h2>

      <section aria-labelledby="backup-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="backup-h" className="text-lg font-bold mb-1">{tr('Backup')}</h2>
        <p className="mb-3">{tr('Saves everything to one zip file: your data for restoring, spreadsheet files (CSV) for Excel, and your photos.')}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={download}>{tr('Download backup')}</button>
          <label className="btn btn-outline">
            {tr('Restore from backup')}
            <input type="file" accept=".zip,application/zip" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try { setBackupMsg(await restoreBackup(f)) } catch (err) { setBackupMsg(err instanceof Error ? err.message : 'Could not read that file.') }
            }} />
          </label>
        </div>
        <p role="status" className="mt-3">{backupMsg}</p>
        <p className="text-sm opacity-80 mt-1">{tr('Restoring adds or updates items from the backup. Nothing else is deleted.')}</p>
      </section>

      <section aria-labelledby="vault-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="vault-h" className="text-lg font-bold mb-1">{tr('Notes folder (Obsidian)')}</h2>
        <p className="mb-3">{tr('Keeps a copy of everything as linked notes you can open in Obsidian: one note per vehicle, project, job and tool, with your photos. Your own writing under "My notes" is kept.')}</p>
        {canPickFolder() ? (
          vault ? (
            <>
              <p className="mb-2">{tr('Saving to')}{' '}<b>{vault.name}</b>{vault.ok ? ' after every change.' : tr(". The browser needs your OK again.")}</p>
              <div className="flex flex-wrap gap-2">
                {!vault.ok && <button className="btn btn-primary" onClick={async () => setVault({ ...vault, ok: await reconnectVaultFolder() })}>{tr('Allow saving again')}</button>}
                {vault.ok && <button className="btn btn-outline" onClick={async () => { setVaultMsg('Reading your notes…'); setVaultMsg(await rescanVault()) }}>{tr('Read my edits from the folder')}</button>}
                <button className="btn btn-outline" onClick={async () => { await forgetVaultFolder(); setVault(undefined); setVaultMsg('Stopped. The notes already in the folder stay there.') }}>{tr('Stop saving there')}</button>
              </div>
            </>
          ) : (
            <button className="btn btn-outline" onClick={async () => {
              try { const name = await pickVaultFolder(); setVault({ name, ok: true }); setVaultMsg(`Saved your notes to ${name}.`) } catch { setVaultMsg('No folder chosen.') }
            }}>{tr('Choose a folder')}</button>
          )
        ) : <p className="text-sm opacity-80 mb-2">{tr('This browser can\'t save to a folder. Download the notes as a zip instead; the Android app will save to a folder.')}</p>}
        <button className="btn btn-outline mt-2" onClick={async () => { setVaultMsg('Making the notes…'); const z = await vaultZip(); save(z, `garage-notes-${today()}.zip`); setVaultMsg(`Notes made (${Math.round(z.size / 1024)} KB).`) }}>{tr('Download notes as a zip')}</button>
        <p role="status" className="mt-3">{vaultMsg}</p>
      </section>

      <section aria-labelledby="demo-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="demo-h" className="text-lg font-bold mb-1">{tr('Demo')}</h2>
        <p className="mb-3">{tr('Try the app with made-up vehicles, jobs, kit and reminders in a separate space. Your own data is never touched, and exiting throws the demo away.')}</p>
        {inDemo
          ? <button className="btn btn-primary" onClick={exitDemo}>{tr('Exit demo')}</button>
          : <button className="btn btn-outline" onClick={enterDemo}>{tr('Try the demo')}</button>}
      </section>

      {/* Mao: import entry. Only when this copy has src/personal/ (the owner's own notes, never on GitHub). */}
      {hasPersonal && <section aria-labelledby="import-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="import-h" className="text-lg font-bold mb-1">{tr('Bring in all my notes')}</h2>
        <p className="mb-3">{tr('Your vehicles and figures from your own notes, and the tools and projects from your old tool finder.')}</p>
        <Link to="/import" className="btn btn-secondary">{tr('Bring in my notes')}</Link>
      </section>}

      {/* Mark (Anya S6/S8): About. */}
      <h2 id="g-about" className="section-label mt-6 mb-2">{tr('About')}</h2>
      <section aria-labelledby="g-about" className="bg-base-200 rounded-box p-4">
        <p className="mb-2">{tr('Everything stays on this device. Nothing is sent anywhere unless you make a backup or choose a notes folder.')}</p>
        <p className="text-sm text-muted">{tr('Version')} {__APP_BUILD__}</p>
        {install && <button type="button" className="btn btn-tonal min-h-11 mt-3" onClick={() => { void install.prompt(); setInstall(null) }}>{tr('Install on this phone')}</button>}
      </section>
      </div>
    </>
  )
}
