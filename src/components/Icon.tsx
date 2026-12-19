import type { CSSProperties } from 'react'
import home from '@material-symbols/svg-400/rounded/home.svg?url'
import homeFill from '@material-symbols/svg-400/rounded/home-fill.svg?url'
import garage from '@material-symbols/svg-400/rounded/garage.svg?url'
import garageFill from '@material-symbols/svg-400/rounded/garage-fill.svg?url'
import build from '@material-symbols/svg-400/rounded/build.svg?url'
import buildFill from '@material-symbols/svg-400/rounded/build-fill.svg?url'
import handyman from '@material-symbols/svg-400/rounded/handyman.svg?url'
import handymanFill from '@material-symbols/svg-400/rounded/handyman-fill.svg?url'
import settings from '@material-symbols/svg-400/rounded/settings.svg?url'
import add from '@material-symbols/svg-400/rounded/add.svg?url'
import arrowBack from '@material-symbols/svg-400/rounded/arrow_back.svg?url'
import car from '@material-symbols/svg-400/rounded/directions_car.svg?url'
import bike from '@material-symbols/svg-400/rounded/two_wheeler.svg?url'
import van from '@material-symbols/svg-400/rounded/airport_shuttle.svg?url'
import chevron from '@material-symbols/svg-400/rounded/chevron_right.svg?url'
import copy from '@material-symbols/svg-400/rounded/content_copy.svg?url'
import image from '@material-symbols/svg-400/rounded/image.svg?url'
import camera from '@material-symbols/svg-400/rounded/photo_camera.svg?url'
import close from '@material-symbols/svg-400/rounded/close.svg?url'
import edit from '@material-symbols/svg-400/rounded/edit.svg?url'
import more from '@material-symbols/svg-400/rounded/more_horiz.svg?url'
import grip from '@material-symbols/svg-400/rounded/drag_indicator.svg?url'
import cart from '@material-symbols/svg-400/rounded/shopping_cart.svg?url'
// Fran: reminders
import bellFill from '@material-symbols/svg-400/rounded/notifications-fill.svg?url'
import payments from '@material-symbols/svg-400/rounded/payments.svg?url'
import paymentsFill from '@material-symbols/svg-400/rounded/payments-fill.svg?url'
import folder from '@material-symbols/svg-400/rounded/folder.svg?url'
import folderFill from '@material-symbols/svg-400/rounded/folder-fill.svg?url'
import bell from '@material-symbols/svg-400/rounded/notifications.svg?url'
import check from '@material-symbols/svg-400/rounded/check.svg?url'
import snooze from '@material-symbols/svg-400/rounded/snooze.svg?url'
import event from '@material-symbols/svg-400/rounded/event.svg?url'
// Mark v9: nav and Jot down
import cartFill from '@material-symbols/svg-400/rounded/shopping_cart-fill.svg?url'
import note from '@material-symbols/svg-400/rounded/edit_note.svg?url'
// Mark: mileage card
import gauge from '@material-symbols/svg-400/rounded/speed.svg?url'
import speed from '@material-symbols/svg-400/rounded/speed.svg?url'
// Fran: reminder tiles
import drop from '@material-symbols/svg-400/rounded/water_drop.svg?url'
import motTick from '@material-symbols/svg-400/rounded/assignment_turned_in.svg?url'
import shield from '@material-symbols/svg-400/rounded/shield.svg?url'
import receipt from '@material-symbols/svg-400/rounded/receipt_long.svg?url'
import chainLink from '@material-symbols/svg-400/rounded/link.svg?url'
import tyre from '@material-symbols/svg-400/rounded/tire_repair.svg?url'
import pause from '@material-symbols/svg-400/rounded/pause.svg?url'

// Mao: search and print
import search from '@material-symbols/svg-400/rounded/search.svg?url'
import print from '@material-symbols/svg-400/rounded/print.svg?url'

// Mao: icons for jobs, projects and Next up (pause and drop are Fran's)
import layers from '@material-symbols/svg-400/rounded/layers.svg?url'
import schedule from '@material-symbols/svg-400/rounded/schedule.svg?url'
import toolbox from '@material-symbols/svg-400/rounded/home_repair_service.svg?url'
import taskAlt from '@material-symbols/svg-400/rounded/task_alt.svg?url'
import storefront from '@material-symbols/svg-400/rounded/storefront.svg?url'
// Mark: sheet action rows (QA CH17)
import trash from '@material-symbols/svg-400/rounded/delete.svg?url'
import tune from '@material-symbols/svg-400/rounded/tune.svg?url'
import bellOff from '@material-symbols/svg-400/rounded/notifications_off.svg?url'
// Mark 19 Dec: Kit merge, Settings rows
import merge from '@material-symbols/svg-400/rounded/merge.svg?url'
import language from '@material-symbols/svg-400/rounded/language.svg?url'
import straighten from '@material-symbols/svg-400/rounded/straighten.svg?url'
import download from '@material-symbols/svg-400/rounded/download.svg?url'
import palette from '@material-symbols/svg-400/rounded/palette.svg?url'
import play from '@material-symbols/svg-400/rounded/play_circle.svg?url'
import folderOpen from '@material-symbols/svg-400/rounded/folder_open.svg?url'
import pound from '@material-symbols/svg-400/rounded/currency_pound.svg?url'

const icons = { merge, language, straighten, download, palette, play, folderOpen, pound, close, edit, more, grip, trash, tune, bellOff,
  layers, schedule, toolbox, taskAlt, storefront,
  search, print,
  home, homeFill, garage, garageFill, build, buildFill, handyman, handymanFill,
  settings, add, arrowBack, car, bike, van, chevron, copy, cart, camera, image,
  bell, bellFill, folder, folderFill, payments, paymentsFill, check, snooze, event,
  cartFill, note, gauge, drop, motTick, shield, receipt, chainLink, tyre, pause, speed,
}
export type IconName = keyof typeof icons

/** Decorative Material Symbol. Always pair with a visible text label. */
export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  const style = { '--icon': `url("${icons[name]}")`, width: size, height: size } as CSSProperties
  return <span className={`icon ${className}`} style={style} aria-hidden="true" />
}
