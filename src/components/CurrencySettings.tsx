import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CURRENCIES, longDay, tr, type Currency } from '../i18n'
import { loadRates, multiCurrency, saveRates, setMultiCurrency, type Rates } from '../lib/currency'

/** Mao: Settings blocks for vehicles with their own money and the hand-typed € rates. Nothing is fetched online. */
const label = (c: Currency) => CURRENCIES.find((x) => x.value === c)!.label

export function CurrencySettings() {
  const saved = useLiveQuery(() => loadRates(), [])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [multi, setMulti] = useState(multiCurrency)
  useEffect(() => { if (saved) setDraft(Object.fromEntries((Object.keys(saved.rates) as Currency[]).filter((c) => c !== 'EUR').map((c) => [c, String(saved.rates[c])]))) }, [saved])
  if (!saved) return null
  const others = CURRENCIES.filter((c) => c.value !== 'EUR')
  const commit = async () => {
    const rates: Rates = { ...saved.rates }
    for (const c of others) { const n = Number((draft[c.value] ?? '').replace(',', '.')); if (n > 0) rates[c.value] = n }
    await saveRates(rates)
  }

  const toggle = (
    <label className="flex items-center gap-3 min-h-12 py-2 mb-2 cursor-pointer">
      <input type="checkbox" className="toggle toggle-primary" checked={multi} onChange={(e) => { setMultiCurrency(e.target.checked); setMulti(e.target.checked) }} />
      <span className="flex-1"><span className="block font-bold">{tr('Vehicles use different currencies')}</span>
        <span className="block text-sm text-muted">{multi ? tr('Pick it for each vehicle, on its Details tab under Edit.') : tr('Off: every amount is in your money above.')}</span></span>
    </label>
  )
  if (!multi) return toggle

  return (
    <>
      {toggle}
      <section>
        <h3 className="text-[17px] font-bold mt-2 mb-1">{tr('Exchange rates')}</h3>
        <p className="text-sm text-muted mb-2">{tr('Typed by hand. Used only for totals in Spending. Each cost keeps the money it was paid in.')}</p>
        <ul className="flex flex-col gap-2">
          {others.map((c) => (
            <li key={c.value} className="flex items-center gap-2">
              <span className="min-w-12">1 € =</span>
              <input className="box flex-1 min-w-0 tabular" inputMode="decimal" aria-label={tr('How many {cur} for 1 €', { cur: label(c.value) })}
                value={draft[c.value] ?? ''} onChange={(e) => setDraft({ ...draft, [c.value]: e.target.value })} onBlur={commit} />
              <span className="min-w-10">{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted mt-2">{saved.editedAt ? tr('Last changed {date}', { date: longDay(saved.editedAt) }) : tr('Starting guesses. Check them and set your own.')}</p>
      </section>
    </>
  )
}
