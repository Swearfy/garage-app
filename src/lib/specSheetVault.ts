import { db } from '../db'
import { specGroups } from './specSheet'

const clean = (s: string) => s.replace(/[*"\\/<>:|?#^[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Manual'

/**
 * Vault files for the torque and fluids sheets: `Vehicles/<name> torque and fluids.md` (a table, ❓ kept)
 * and the user's manual PDFs in attachments/, linked from the sheet with Obsidian's #page= links.
 */
export async function sheetVaultFiles(vName: Map<string, string>): Promise<Map<string, string | Blob>> {
  const [rows, manuals] = await Promise.all([db.specRows.toArray(), db.manuals.toArray()])
  const files = new Map<string, string | Blob>()
  const mFile = new Map<string, string>()
  const used = new Set<string>()
  for (const m of [...manuals].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    let base = clean(`${vName.get(m.vehicleId) ?? 'Vehicle'} ${m.name.replace(/\.pdf$/i, '')}`), n = base, i = 2
    while (used.has(n.toLowerCase())) n = `${base} (${i++})`
    used.add(n.toLowerCase())
    mFile.set(m.id, `${n}.pdf`)
    files.set(`attachments/${n}.pdf`, m.blob)
  }
  const cell = (s?: string) => (s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ')
  for (const [vid, name] of vName) {
    const mine = rows.filter((r) => r.vehicleId === vid).sort((a, b) => a.order - b.order)
    const vm = manuals.filter((m) => m.vehicleId === vid)
    if (!mine.length && !vm.length) continue
    const parts = [`---\nvehicle: "[[${name}]]"\n---`, `# ${name}: torque and fluids`, '❓ = not confirmed by the maker. Check it before you rely on it.']
    for (const g of specGroups) {
      const gr = mine.filter((r) => r.group === g)
      if (!gr.length) continue
      parts.push(`## ${g}\n| What | Figure | Source |\n|---|---|---|\n${gr.map((r) => {
        const src = [cell(r.source), r.manualId && mFile.get(r.manualId) ? `[[${mFile.get(r.manualId)}${r.page ? `#page=${r.page}` : ''}]]` : '', r.url ? `[web](${r.url})` : ''].filter(Boolean).join(' · ')
        return `| ${cell(r.item)} | ${cell(r.value)}${r.confirmed ? '' : ' ❓'} | ${src} |`
      }).join('\n')}`)
    }
    if (vm.length) parts.push(`## Manuals\n${vm.map((m) => `- [[${mFile.get(m.id)}]]`).join('\n')}`)
    files.set(`Vehicles/${clean(`${name} torque and fluids`)}.md`, parts.join('\n\n') + '\n')
  }
  return files
}
