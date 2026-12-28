import { Link } from 'react-router'
import type { Vehicle } from '../db'
import { dueColour } from '../lib/dueColour'
import type { CardInfo, MainDue } from '../lib/vehicleLines'
import { kindIcon } from '../lib/vehicles'
import { usePhotoUrl } from '../lib/usePhoto'
import { Icon } from './Icon'
import { PlacedPhoto } from './PlacedPhoto'
import { num, tr } from '../i18n'

const Chip = ({ m }: { m: MainDue }) => (
  <span className={`due-chip ${dueColour[m.tone].text} ${dueColour[m.tone].border}`}>{!m.unset && !m.noDate && <Icon name={dueColour[m.tone].icon} size={15} />}{[m.label, m.short].filter(Boolean).join(' ')}</span>
)

/**
 * One vehicle on the first page (PAGE-RULES 2): its photo fills the card, the words lie along the bottom edge, all of it one link.
 * The fade is dark in every theme, because it sits on a photo. Without a photo it is a card in the theme's colours.
 */
export function VehiclePic({ v, info }: { v: Vehicle; info: CardInfo }) {
  const url = usePhotoUrl(v.photoId), photo = !!v.photoId
  return (
    <Link to={`/garage/${v.id}`} className={`vpic ${photo ? 'vpic-photo' : ''}`}>
      {url && <PlacedPhoto url={url} pos={v.photoPos} />}
      {!photo && <Icon name={kindIcon[v.kind]} size={84} className="absolute inset-x-0 top-3 mx-auto text-primary opacity-60" />}
      <CardWords v={v} info={info} />
    </Link>
  )
}

/** The words along the bottom edge of a card, also shown while its photo is being placed. */
export function CardWords({ v, info }: { v: Pick<Vehicle, 'nickname' | 'reg' | 'mileage' | 'unit'>; info: CardInfo }) {
  return (
      <span className="vpic-words">
        {/* All on one line, or the name first and the plate with the miles under it. */}
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="min-w-0 line-clamp-2 break-words font-display text-[1.375rem] font-bold leading-tight">{v.nickname}</span>
          <span className="flex-auto flex items-center gap-2.5">
            {v.reg && <span className="plate plate-s">{v.reg}</span>}
            {v.mileage != null && <span className="ms-auto shrink-0 tabular text-sm font-semibold">{num(v.mileage)} {v.unit === 'km' ? 'km' : tr('miles')}</span>}
          </span>
        </span>
        <span className="text-[.9375rem] leading-snug">{info.state}{info.soon > 0 && <>, <span className="text-warning">{tr('{n} issue to fix soon', { n: info.soon })}</span></>}</span>
        <span className="flex flex-wrap gap-1.5">{info.main.map((m) => <Chip key={m.key} m={m} />)}</span>
        {info.late && <span className="flex items-start gap-2 text-[.9375rem] leading-snug font-medium text-error">
          <Icon name="warn" size={16} className="shrink-0 mt-[.15rem]" /><span className="min-w-0 line-clamp-2 break-words">{info.late.text}{info.late.more > 0 && ` ${tr('and {n} more', { n: info.late.more })}`}</span></span>}
        {info.project && <span className={`flex items-start gap-2 text-[.9375rem] leading-snug font-medium ${info.project.paused ? 'paused-text' : ''}`}>
          <Icon name={info.project.paused ? 'pause' : 'build'} size={16} className="shrink-0 mt-[.15rem]" /><span className="min-w-0 line-clamp-2 break-words">{info.project.text}</span></span>}
      </span>
  )
}
