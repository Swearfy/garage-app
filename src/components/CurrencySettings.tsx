import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, now } from '../db'
import { CURRENCIES, currency as settingsCurrency, longDay, tr, type Currency } from '../i18n'
import { loadRates, multiCurrency, saveRates, setMultiCurrency, vehicleCurrency, type Rates } from '../lib/currency'

/** Mao: Settings blocks for money per vehicle and the hand-typed € rates. Nothing is fetched online. */
const label = (c: Currency) => CURRENCIES.find((x) => x.value === c)!.label

export function CurrencySettings() {
  const vehicles = useLiveQuery(() => db.vehicles.filter((v) => !v.archived).toArray(), [])
  const saved = useLiveQuery(() => loadRates(), [])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [multi, setMulti] = useState(multiCurrency)
  useEffect(() => { if (saved) setDraft(Object.fromEntries((Object.keys(saved.rates) as Currency[]).filter((c) => c !== 'EUR').map((c) => [c, String(saved.rates[c])]))) }, [saved])
  if (!vehicles || !saved) return null
  const others = CURRENCIES.filter((c) => c.value !== 'EUR')
  const commit = async () => {
    const rates: Rates = { ...saved.rates }
    for (const c of others) { const n = Number((draft[c.value] ?? '').replace(',', '.')); if (n > 0) rates[c.value] = n }
    await saveRates(rates)
  }

  const toggle = (
    <label className="flex items-center gap-3 min-h-12 bg-base-200 rounded-box px-4 py-2 mb-4 cursor-pointer">
      <input type="checkbox" className="toggle toggle-primary" checked={multi} onChange={(e) => { setMultiCurrency(e.target.checked); setMulti(e.target.checked) }} />
      <span className="flex-1"><span className="block font-bold">{tr('Vehicles use different currencies')}</span>
        <span className="block text-sm text-muted">{tr('Off: every amount is in your money above.')}</span></span>
    </label>
  )
  if (!multi) return toggle

  return (
    <>
      {toggle}
      <fieldset className="fieldset bg-base-200 rounded-box p-4 mb-4 min-w-0">
        <legend className="fieldset-legend text-lg">{tr('Exchange rates')}</legend>
        <p className="text-sm text-muted mb-2">{tr('Typed by hand. Used only for totals in Spending. Each cost keeps the money it was paid in.')}</p>
        <ul className="flex flex-col gap-2">
          {others.map((c) => (
            <li key={c.value} className="flex items-center gap-2">
              <span className="min-w-14">1 €  =</span>
              <input className="input flex-1 min-w-0 tabular" inputMode="decimal" aria-label={tr('How many {cur} for 1 €', { cur: label(c.value) })}
                value={draft[c.value] ?? ''} onChange={(e) => setDraft({ ...draft, [c.value]: e.target.value })} onBlur={commit} />
              <span className="min-w-10">{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted mt-2">{saved.editedAt ? tr('Last changed {date}', { date: longDay(saved.editedAt) }) : tr('Starting guesses. Check them and set your own.')}</p>
      </fieldset>

      {vehicles.length > 0 && (
        <fieldset className="fieldset bg-base-200 rounded-box p-4 mb-4 min-w-0">
          <legend className="fieldset-legend text-lg">{tr('Money for each vehicle')}</legend>
          <ul className="flex flex-col gap-3">
            {vehicles.map((v) => (
              <li key={v.id}>
                <p className="font-bold mb-1">{v.nickname}</p>
                <div role="radiogroup" aria-label={v.nickname} className="flex gap-1 p-1 rounded-2xl bg-base-300/50">
                  {CURRENCIES.map((o) => (
                    <label key={o.value} className={`flex-1 flex items-center justify-center min-h-11 px-3 rounded-xl font-bold cursor-pointer text-base has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${vehicleCurrency(v) === o.value ? 'bg-base-300 text-base-content' : 'text-muted'}`}>
                      <input type="radio" className="sr-only" name={`cur-${v.id}`} checked={vehicleCurrency(v) === o.value}
                        onChange={() => db.vehicles.update(v.id, { currency: o.value === settingsCurrency ? undefined : o.value, updatedAt: now() })} />
                      {o.label}
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted mt-2">{tr('New costs on a vehicle count in its money. Spending shows totals in your Settings money.')}</p>
        </fieldset>
      )}
    </>
  )
}
