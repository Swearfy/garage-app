import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { TopBar } from '../components/ui'
import { buildBackup, backupFileName, restoreBackup } from '../lib/export'
import { canPickFolder, forgetVaultFolder, pickVaultFolder, reconnectVaultFolder, rescanVault, vaultFolder, vaultZip } from '../lib/vault'
import { today } from '../db'
import { clearDemo, hasDemo, loadDemo } from '../lib/demo'
import { hasPersonal } from '../lib/personal'
import { loadSettings, saveSettings, type Settings, type ThemeChoice, type TextSize } from '../settings'

// Mark: Anya's darker set (DESIGN-SYSTEM.md, Themes). Swatch = [background, accent].
const themes: { value: ThemeChoice; label: string; sw: [string, string] }[] = [
  { value: 'night-burgundy', label: 'Night, burgundy', sw: ['#150C10', '#D496AB'] },
  { value: 'night-lavender', label: 'Night, lavender', sw: ['#100E17', '#B3A8E8'] },
  { value: 'night-amber', label: 'Night, amber', sw: ['#14100A', '#E2B06A'] },
  { value: 'night-teal', label: 'Night, teal', sw: ['#0A1312', '#7FC9BD'] },
  { value: 'night-moss', label: 'Night, moss', sw: ['#0E120A', '#ABC98B'] },
  { value: 'brass', label: 'Brass, dimmed', sw: ['#0B0C0D', '#C9A253'] },
  { value: 'sage', label: 'Sage, dimmed', sw: ['#0A0C0B', '#8FB89A'] },
  { value: 'dusk', label: 'Dusk, dimmed', sw: ['#0A0B0E', '#8FA9D6'] },
  { value: 'paper', label: 'Warm paper (light)', sw: ['#F4F3EF', '#E6B85C'] },
  { value: 'phone', label: 'Match my phone', sw: ['#000000', '#F4F3EF'] },
]
const sizes: { value: TextSize; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' },
  { value: 'larger', label: 'Larger' },
]

export function SettingsPage() {
  const [s, setS] = useState<Settings>(loadSettings)
  const [backupMsg, setBackupMsg] = useState('')
  async function download() {
    setBackupMsg('Making the backup…')
    const blob = await buildBackup()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = backupFileName()
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    setBackupMsg(`Backup made: ${a.download} (${Math.round(blob.size / 1024)} KB). If nothing downloaded, this screen can't save files; use the app on your phone or PC.`)
  }
  const [demo, setDemo] = useState(false)
  useEffect(() => { void hasDemo().then(setDemo) }, [])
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
      <TopBar title="Settings" back="/" />
      <div className="px-4">

      <fieldset className="fieldset bg-base-200 rounded-box p-4 mb-4 min-w-0">
        <legend className="fieldset-legend text-lg">Look</legend>
        {themes.map((t) => (
          <label key={t.value} className="label min-h-12 gap-3 text-base-content text-base">
            <input type="radio" name="theme" className="radio radio-primary" checked={s.theme === t.value}
              onChange={() => update({ ...s, theme: t.value })} />
            <span aria-hidden className="inline-flex w-9 h-6 rounded-md overflow-hidden border border-neutral shrink-0">
              <span className="flex-1" style={{ background: t.sw[0] }} /><span className="flex-1" style={{ background: t.sw[1] }} />
            </span>
            <span className="whitespace-normal min-w-0">{t.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="fieldset bg-base-200 rounded-box p-4">
        <legend className="fieldset-legend text-lg">Text size</legend>
        {sizes.map((t) => (
          <label key={t.value} className="label min-h-12 gap-3 text-base-content text-base">
            <input type="radio" name="size" className="radio radio-primary" checked={s.textSize === t.value}
              onChange={() => update({ ...s, textSize: t.value })} />
            {t.label}
          </label>
        ))}
      </fieldset>

      <section aria-labelledby="backup-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="backup-h" className="text-lg font-bold mb-1">Backup</h2>
        <p className="mb-3">Saves everything to one zip file: your data for restoring, spreadsheet files (CSV) for Excel, and your photos.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={download}>Download backup</button>
          <label className="btn btn-outline">
            Restore from backup
            <input type="file" accept=".zip,application/zip" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try { setBackupMsg(await restoreBackup(f)) } catch (err) { setBackupMsg(err instanceof Error ? err.message : 'Could not read that file.') }
            }} />
          </label>
        </div>
        <p role="status" className="mt-3">{backupMsg}</p>
        <p className="text-sm opacity-80 mt-1">Restoring adds or updates items from the backup. Nothing else is deleted.</p>
      </section>

      <section aria-labelledby="vault-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="vault-h" className="text-lg font-bold mb-1">Notes folder (Obsidian)</h2>
        <p className="mb-3">Keeps a copy of everything as linked notes you can open in Obsidian: one note per vehicle, project, job and tool, with your photos. Your own writing under "My notes" is kept.</p>
        {canPickFolder() ? (
          vault ? (
            <>
              <p className="mb-2">Saving to <b>{vault.name}</b>{vault.ok ? ' after every change.' : '. The browser needs your OK again.'}</p>
              <div className="flex flex-wrap gap-2">
                {!vault.ok && <button className="btn btn-primary" onClick={async () => setVault({ ...vault, ok: await reconnectVaultFolder() })}>Allow saving again</button>}
                {vault.ok && <button className="btn btn-outline" onClick={async () => { setVaultMsg('Reading your notes…'); setVaultMsg(await rescanVault()) }}>Read my edits from the folder</button>}
                <button className="btn btn-outline" onClick={async () => { await forgetVaultFolder(); setVault(undefined); setVaultMsg('Stopped. The notes already in the folder stay there.') }}>Stop saving there</button>
              </div>
            </>
          ) : (
            <button className="btn btn-outline" onClick={async () => {
              try { const name = await pickVaultFolder(); setVault({ name, ok: true }); setVaultMsg(`Saved your notes to ${name}.`) } catch { setVaultMsg('No folder chosen.') }
            }}>Choose a folder</button>
          )
        ) : <p className="text-sm opacity-80 mb-2">This browser can't save to a folder. Download the notes as a zip instead; the Android app will save to a folder.</p>}
        <button className="btn btn-outline mt-2" onClick={async () => { setVaultMsg('Making the notes…'); const z = await vaultZip(); save(z, `garage-notes-${today()}.zip`); setVaultMsg(`Notes made (${Math.round(z.size / 1024)} KB).`) }}>Download notes as a zip</button>
        <p role="status" className="mt-3">{vaultMsg}</p>
      </section>

      <section aria-labelledby="demo-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="demo-h" className="text-lg font-bold mb-1">Demo data</h2>
        <p className="mb-3">Made-up vehicles, jobs, kit and reminders so you can see how the app works. Clearing removes only the demo items, never yours.</p>
        {demo
          ? <button className="btn btn-outline" onClick={async () => { await clearDemo(); setDemo(false) }}>Clear demo data</button>
          : <button className="btn btn-outline" onClick={async () => { await loadDemo(); setDemo(true) }}>Try with demo data</button>}
      </section>

      {/* Mao: import entry. Only when this copy has src/personal/ (the owner's own notes, never on GitHub). */}
      {hasPersonal && <section aria-labelledby="import-h" className="bg-base-200 rounded-box p-4 mt-4">
        <h2 id="import-h" className="text-lg font-bold mb-1">Bring in all my notes</h2>
        <p className="mb-3">Your vehicles and figures from your own notes, and the tools and projects from your old tool finder.</p>
        <Link to="/import" className="btn btn-secondary">Bring in my notes</Link>
      </section>}
      </div>
    </>
  )
}
