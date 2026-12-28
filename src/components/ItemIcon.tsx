import type { Category, Tool } from '../db'
import { usePhotoUrl } from '../lib/usePhoto'
import { Icon, type IconName } from './Icon'

/** By the words in its category, English or Romanian; the first that fits. */
const byWords: [RegExp, IconName][] = [
  [/lift|hold|ridic|sus[tț]in/i, 'jack'], [/broken|stuck|blocat|rupt/i, 'hardware'], [/drill|cutting|diy|g[aă]uri|t[aă]iere/i, 'drill'],
  [/fluid|servic|oil|lichid|ulei|revizi/i, 'oil'], [/brake|suspension|tyre|wheel|fr[aâ]n|suspensi|anvelop|ro[tț]i/i, 'wheel'], [/engine|cool|motor(?!b|c)|r[aă]cire/i, 'settings'],
  [/bike|motorb|motocicl/i, 'bike'], [/electr|wir|cabl/i, 'bolt'], [/body|rust|paint|carose|rugin|vops/i, 'paint'], [/clean|detail|cur[aă][tț]/i, 'clean'],
  [/safety|protec|siguran/i, 'shield'], [/consum|stock/i, 'box'], [/hand|tool|scul/i, 'build'],
]
/** "Șuruburi" as "Suruburi": the word ends below only know plain letters. */
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
/** A few names say it better than any category. */
const byName: [RegExp, IconName][] = [
  [/\b(oil|ulei)\b(?!.*(filter|filtr|wrench|cheie))/i, 'oil'], [/\b(batter(y|ies)|bateri[ei]|baterie)\b/i, 'bolt'], [/\b(screws?|bolts?|nuts?|washers?|surub(uri)?|piulita|piulite|saib[ae])\b/i, 'hardware'],
  [/\b(filters?|filtr(u|e))\b(?!.*(wrench|cheie))/i, 'settings'], [/\b(tyres?|anvelop[ae]?)\b/i, 'wheel'],
]
export function itemIcon(category: string | undefined, t?: Pick<Tool, 'kind' | 'part'> & { name?: string }): IconName {
  const named = t?.name && byName.find(([re]) => re.test(plain(t.name!)))?.[1]
  if (named) return named
  const hit = category && byWords.find(([re]) => re.test(category))?.[1]
  return hit || (t?.part ? 'settings' : t?.kind === 'material' ? 'box' : 'build')
}

/** What stands in front of an item in a list: its first photo, or the icon of its category. 44 px. */
export function ItemIcon({ item, category }: { item: Pick<Tool, 'kind' | 'part' | 'photoId'> & { name?: string }; category?: Category | string }) {
  const url = usePhotoUrl(item.photoId)
  return url ? <img src={url} alt="" className="w-11 h-11 shrink-0 rounded-[10px] object-cover" />
    : <span className="w-11 h-11 shrink-0 rounded-[10px] bg-base-300 text-primary flex items-center justify-center"><Icon name={itemIcon(typeof category === 'string' ? category : category?.name, item)} size={22} /></span>
}
