import { useEffect, useRef, useState } from 'react'
import { CurrencySettings } from '../components/CurrencySettings'
import { Icon } from '../components/Icon'
import { PickerList, Sheet, showToast } from '../components/inplace'
import { FormField, NoteBody, NoteHeading, NoteRow, PageHead } from '../components/note'
import { db, today } from '../db'
import { enterDemo, exitDemo, inDemo } from '../lib/demoMode'
import { backupFileName, buildBackup, openBackup, type OpenedBackup } from '../lib/export'
import { setOwnerAlerts, useMutedOwners, useOwners } from '../lib/owners'
import { hasPersonal } from '../lib/personal'
import { daysBetween } from '../lib/reminders'
import { syncNotifications } from '../lib/remindersNotify'
import { canPickFolder, forgetVaultFolder, pickVaultFolder, reconnectVaultFolder, rescanVault, vaultFolder, vaultZip, type PickedFolder } from '../lib/vault'
import { loadSettings, saveSettings, type Settings, type TextSize, type ThemeChoice } from '../settings'
import { CURRENCIES, LANGS, currency, lang, saveLangSettings, fmtDate, tr } from '../i18n'

/** Picture garage (X2): one page of plain rows. Each opens one small sheet, or does its thing straight away. */
const themes: { value: ThemeChoice; label: string; sw: [string, string] }[] = [ // [background, accent]
  { value: 'burgundy', label: tr('Burgundy'), sw: ['#1E1115', '#E3A3B0'] },
  { value: 'ink', label: tr('Ink'), sw: ['#15131D', '#A99FD6'] },
  { value: 'graphite', label: tr('Graphite'), sw: ['#101616', '#86BDB3'] },
  { value: 'charcoal', label: tr('Charcoal'), sw: ['#171513', '#D4AE74'] },
  { value: 'moss', label: tr('Moss'), sw: ['#131610', '#A9C08D'] },
  { value: 'paper', label: tr('Warm paper (light)'), sw: ['#F4F3EF', '#7A5200'] },
  { value: 'phone', label: tr('Match my phone'), sw: ['#000000', '#F4F3EF'] },
]
const sizes: { value: TextSize; label: string }[] = [{ value: 'normal', label: tr('Normal') }, { value: 'large', label: tr('Large') }, { value: 'larger', label: tr('Larger') }]
const LAST = 'garage.lastBackup'
type Open = 'colours' | 'size' | 'lang' | 'money' | 'folder' | 'cats' | 'places' | 'alerts' | 'about' | 'wipe'

function saveFile(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
function backupAge(day: string | null) {
  if (!day) return tr('None yet')
  const n = daysBetween(day, today())
  return n <= 0 ? tr('Last one today') : tr('Last one {n} days ago', { n })
}

export function SettingsPage() {
  const [s, setS] = useState<Settings>(loadSettings)
  const [open, setOpen] = useState<Open | null>(null)
  const [msg, setMsg] = useState('')
  const [last, setLast] = useState(() => localStorage.getItem(LAST))
  const [wipeWord, setWipeWord] = useState('')
  const wipeWordNeeded = tr('DELETE')
  const restore = useRef<HTMLInputElement>(null)
  const owners = useOwners(), muted = useMutedOwners()
  // Offered only when the browser can install it; no banners.
  const [install, setInstall] = useState<{ prompt: () => Promise<void> } | null>(null)
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setInstall(e as unknown as { prompt: () => Promise<void> }) }
    addEventListener('beforeinstallprompt', on)
    return () => removeEventListener('beforeinstallprompt', on)
  }, [])
  const [vault, setVault] = useState<{ name: string; ok: boolean } | undefined>()
  const [vaultMsg, setVaultMsg] = useState('')
  useEffect(() => { void vaultFolder().then(setVault) }, [])
  // A folder that already holds notes this app doesn't know: ask first.
  const [picked, setPicked] = useState<PickedFolder | null>(null)
  const chooseFolder = async () => {
    try { const p = await pickVaultFolder(); if (p.strangers) { setOpen(null); setPicked(p) } else await saveTo(p) } catch { setOpen('folder'); setVaultMsg(tr('No folder chosen.')) }
  }
  const saveTo = async (p: PickedFolder) => {
    setPicked(null); setOpen('folder'); setVaultMsg(tr('Saving…'))
    try { const name = await p.use(); setVault({ name, ok: true }); setVaultMsg(tr('Saved your notes to {x}.', { x: name })) } catch { setVault(await vaultFolder()); setVaultMsg(tr('Saving did not work.')) }
  }

  const update = (next: Settings) => { setS(next); saveSettings(next) }
  const [backup, setBackup] = useState<OpenedBackup | null>(null)
  const close = () => { setOpen(null); setWipeWord('') }
  async function backUp() {
    setMsg(tr('Making the backup…'))
    const blob = await buildBackup(), file = backupFileName()
    saveFile(blob, file)
    if (!inDemo) { localStorage.setItem(LAST, today()); setLast(today()) }
    setMsg(tr("Backup made: {file} ({kb} KB). If nothing downloaded, this screen can't save files; use the app on your phone or PC.", { file, kb: Math.round(blob.size / 1024) }))
  }

  return (
    <>
      <PageHead back="/" title={tr('Settings')} />
      <NoteBody>
        <NoteHeading>{tr('How it looks')}</NoteHeading>
        <NoteRow title={tr('Colours')} value={themes.find((t) => t.value === s.theme)?.label} end="chevron" onClick={() => setOpen('colours')} />
        <NoteRow title={tr('Text size')} value={sizes.find((t) => t.value === s.textSize)?.label} end="chevron" onClick={() => setOpen('size')} />
        <NoteRow title={tr('Language')} value={LANGS.find((l) => l.value === lang)?.label} end="chevron" onClick={() => setOpen('lang')} />
        <NoteRow title={tr('Money')} value={CURRENCIES.find((c) => c.value === currency)?.label} end="chevron" onClick={() => setOpen('money')} />

        <NoteHeading>{tr('Your data')}</NoteHeading>
        <NoteRow title={tr('Back up now')} value={backupAge(last)} end="chevron" onClick={() => void backUp()} />
        <NoteRow title={tr('Put a backup back')} end="chevron" onClick={() => restore.current?.click()} />
        <p role="status" className={msg ? 'text-[15px] text-muted py-2' : ''}>{msg}</p>
        <NoteRow title={tr('Recently deleted')} sub={tr('Kept for 30 days')} end="chevron" to="/settings/deleted" />
        <NoteRow title={tr('Save to a folder')} sub={tr('Notes you can open in Obsidian')} value={vault ? vault.name : tr('Off')} end="chevron" onClick={() => setOpen('folder')} />
        {hasPersonal && !inDemo && <NoteRow title={tr('Bring in my notes')} end="chevron" to="/import" />}

        <NoteHeading>{tr('Other')}</NoteHeading>
        <NoteRow title={tr('Phone reminders')} end="chevron" onClick={() => setOpen('alerts')} />
        <NoteRow title={inDemo ? tr('Back to your own data') : tr('Try it with made-up data')} end="chevron" onClick={inDemo ? exitDemo : enterDemo} />
        {install && <NoteRow title={tr('Install on this phone')} end="chevron" onClick={() => { void install.prompt(); setInstall(null) }} />}
        <NoteRow title={tr('About this app')} end="chevron" onClick={() => setOpen('about')} />
        <p className="text-[15px] text-muted mt-3">{tr('Everything stays on this phone unless you make a backup.')}</p>
      </NoteBody>
      <input ref={restore} type="file" accept=".zip,application/zip" className="hidden" aria-hidden tabIndex={-1} onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try { setMsg(''); setBackup(await openBackup(f)) } catch (err) { setMsg(err instanceof Error ? err.message : tr('Could not read that file.')) }
      }} />

      <Sheet open={!!backup} title={tr('Restore this backup?')} onClose={() => setBackup(null)}>
        {backup && <>
          <p className="text-[15px] text-muted mb-1">{backup.day ? tr('Made on {date}.', { date: fmtDate(backup.day, { day: 'numeric', month: 'short', year: 'numeric' }) }) : ''}</p>
          {([[tr('Vehicles'), backup.vehicles], [tr('Projects'), backup.projects], [tr('Items'), backup.items], [tr('Reminders'), backup.reminders]] as const).map(([k, n]) => <div key={k} className="note-line flex items-center min-h-11"><span className="flex-1">{k}</span><span className="tabular">{n}</span></div>)}
          <p className="text-[15px] my-3">{tr('Anything you changed after this backup goes back to how it was. New things you added stay.')}</p>
          <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={async () => {
            setBackup(null)
            try {
              const undo = await backup.apply(); void syncNotifications()
              showToast(tr('Backup restored'), async () => { await undo(); void syncNotifications() })
            } catch { setMsg(tr('That did not work, so nothing was changed.')) }
          }}>{tr('Restore')}</button>
        </>}
      </Sheet>

      <Sheet open={open === 'colours'} title={tr('Colours')} onClose={close}>
        <ul>{themes.map((t) => (
          <li key={t.value}><button type="button" aria-pressed={s.theme === t.value} className="note-row note-line" onClick={() => update({ ...s, theme: t.value })}>
            <span aria-hidden className="flex w-14 h-8 rounded-md overflow-hidden border border-neutral shrink-0"><span className="flex-[2]" style={{ background: t.sw[0] }} /><span className="flex-1" style={{ background: t.sw[1] }} /></span>
            <span className="flex-1 font-semibold">{t.label}</span>{s.theme === t.value && <Icon name="check" />}
          </button></li>
        ))}</ul>
      </Sheet>
      <Sheet open={open === 'size'} title={tr('Text size')} onClose={close}><PickerList value={s.textSize} options={sizes} onPick={(textSize) => update({ ...s, textSize })} /></Sheet>
      <Sheet open={open === 'lang'} title={tr('Language')} onClose={close}><PickerList value={lang} options={LANGS} onPick={(l) => saveLangSettings({ lang: l })} /></Sheet>
      <Sheet open={open === 'money'} title={tr('Money')} onClose={close}>
        <PickerList options={CURRENCIES} value={currency} onPick={(v) => saveLangSettings({ currency: v })} />
        <p className="text-sm text-muted mt-3 mb-4">{tr('Your main money. Spending totals are shown in it.')}</p>
        <CurrencySettings />
      </Sheet>

      <Sheet open={open === 'alerts'} title={tr('Phone reminders')} onClose={close}>
        <p className="mb-3">{tr('Phone alerts come with the Android app: 9 am, a set number of days before and on the day.')}</p>
        {owners.map((o) => (
          <label key={o} className="flex items-center gap-3 min-h-12 cursor-pointer">
            <input type="checkbox" className="toggle toggle-primary" checked={!muted.includes(o)} onChange={(e) => { setOwnerAlerts(o, e.target.checked); void syncNotifications() }} />{tr("Alert me for {name}'s vehicles", { name: o })}
          </label>
        ))}
        <p className="text-sm text-muted mt-2">{tr('Your own vehicles always alert. Reminders still show in the app when alerts are off.')}</p>
      </Sheet>

      <Sheet open={open === 'folder'} title={tr('Save to a folder')} onClose={close}>
        <p className="mb-3">{tr('Keeps a copy of everything as linked notes you can open in Obsidian: one note per vehicle, project, job and tool, with your photos. Your own writing under "My notes" is kept.')}</p>
        {!canPickFolder() ? <p className="text-sm text-muted">{tr("This browser can't save to a folder. Download the notes instead.")}</p> : vault ? <>
          <p className="mb-3">{tr('Saving to')} <b>{vault.name}</b>{vault.ok ? '' : tr('. The browser needs your OK again.')}</p>
          <div className="flex flex-col gap-2">
            {!vault.ok && <button type="button" className="btn btn-primary" onClick={async () => setVault({ ...vault, ok: await reconnectVaultFolder() })}>{tr('Allow saving again')}</button>}
            {vault.ok && <button type="button" className="btn btn-tonal" onClick={async () => { setVaultMsg(tr('Reading your notes…')); const got = await rescanVault(); setVaultMsg(got.text); if (got.undo) showToast(tr('Edits read'), async () => { await got.undo!(); setVaultMsg('') }) }}>{tr('Read my edits from the folder')}</button>}
            <button type="button" className="btn btn-tonal" onClick={async () => { await forgetVaultFolder(); setVault(undefined); setVaultMsg(tr('Stopped. The notes already in the folder stay there.')) }}>{tr('Stop saving there')}</button>
          </div>
        </> : <button type="button" className="btn btn-primary w-full" onClick={() => void chooseFolder()}>{tr('Choose a folder')}</button>}
        <button type="button" className="btn btn-tonal w-full mt-2" onClick={async () => { setVaultMsg(tr('Making the notes…')); const z = await vaultZip(); saveFile(z, `garage-notes-${today()}.zip`); setVaultMsg(tr('Notes made ({kb} KB).', { kb: Math.round(z.size / 1024) })) }}>{tr('Download the notes (zip)')}</button>
        <p role="status" className="mt-3">{vaultMsg}</p>
      </Sheet>

      <Sheet open={open === 'about'} title={tr('About this app')} onClose={close}>
        <p className="mb-2">{tr('Everything stays on this device. Nothing is sent anywhere unless you make a backup or choose a notes folder.')}</p>
        <p className="text-muted">{tr('Version')} {__APP_BUILD__}</p>
        {!inDemo && <button type="button" className="link-btn !text-error mt-4" onClick={() => setOpen('wipe')}><Icon name="trash" size={20} />{tr('Delete everything…')}</button>}
      </Sheet>
      <Sheet open={!!picked} title={tr('Save to a folder')} onClose={() => { setPicked(null); setOpen('folder') }}>
        {picked && <>
          <p className="mb-2 font-semibold">{tr('This folder already has {n} notes.', { n: picked.strangers })}</p>
          <p className="text-[15px] text-muted mb-4">{tr('They are not in this app and stay as they are. To get them into the app, restore a backup first.')}</p>
          <div className="grid gap-2">
            <button type="button" className="btn btn-primary w-full !rounded-[10px]" onClick={() => void saveTo(picked)}>{tr('Add mine, keep them')}</button>
            <button type="button" className="btn btn-tonal w-full" onClick={() => { setPicked(null); void chooseFolder() }}>{tr('Choose another folder')}</button>
          </div>
        </>}
      </Sheet>
      {/* Wipes this device only after typing the word. */}
      <Sheet open={open === 'wipe'} title={tr('Delete everything?')} onClose={close}>
        <p className="mb-3">{tr("This removes every vehicle, project, date, thing you own, cost and photo from this device. It can't be undone. Your look and language settings, and notes already saved in a folder, stay.")}</p>
        <button type="button" className="btn btn-tonal w-full mb-4" onClick={() => void backUp()}><Icon name="download" />{tr('Make a backup first')}</button>
        <FormField label={tr('Type {word} to confirm', { word: wipeWordNeeded })}><input className="box" autoComplete="off" value={wipeWord} onChange={(e) => setWipeWord(e.target.value)} /></FormField>
        <button type="button" className="btn btn-error w-full mt-3" disabled={plainUpper(wipeWord) !== plainUpper(wipeWordNeeded)}
          onClick={async () => { await db.delete(); location.hash = '#/'; location.reload() }}><Icon name="trash" />{tr('Delete everything')}</button>
      </Sheet>
    </>
  )
}

/** Upper case without accents, so STERGE counts for ȘTERGE. */
const plainUpper = (s: string) => s.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
