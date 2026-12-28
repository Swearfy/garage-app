import type { Entry } from '../index'

/** The parts list of a vehicle (PAGE-RULES 15). Key = the English text, value = the Romanian. Words other pages have too stay where they are. */
export const partsList = {
  'New part': 'Piesă nouă',
  'No parts yet': 'Nicio piesă încă',
  '{x} owned': '{x} deținut',
  '{x} on wishlist': '{x} în wishlist',
  'On your wishlist: {x}': 'În wishlist: {x}',
  '{n} added, {m} you already own': '{n} adăugate, {m} le ai deja',
  '{n} added to your wishlist': '{n} adăugate în wishlist',
  'Add to a project': 'Adaugă la un proiect',
  'Add {x} to wishlist': 'Adaugă {x} în wishlist',
  'Take {x} off your wishlist': 'Scoate {x} din wishlist',
  'How much for {x}': 'Cât pentru {x}',
  'For what': 'Pentru ce',
  'Rename {x}': 'Redenumește {x}',
  'Already on this list': 'Deja în listă',
  'Not owned': 'Nedeținut',
  'Low (part)': 'Pe terminate',
  'Select {n}': 'Selectează {n}',
  'Already on your wishlist': 'Deja în wishlist',
  'Off your wishlist: {x}': 'Scos din wishlist: {x}',
  'Added to {x}': 'Adăugat la {x}',
  'Already there': 'Există deja',
  'On your wishlist: {x} for {n} vehicles': 'În wishlist: {x} pentru {n} vehicule',
  'Already there, tap to add': 'Există deja, apasă ca să adaugi',
  'Type a number, such as 3 or 4 L.': 'Scrie un număr, de exemplu 3 sau 4 L.',
  'Name of the group': 'Numele grupului',
  '{name}, its parts list, mileage, reminders and issues are deleted. For 30 days you can get them back in Settings.': '{name}, lista de piese, kilometrajul, mementourile și problemele se șterg. Timp de 30 de zile le poți recupera din Setări.',
  'last paid': 'ultimul preț plătit',
  'Part numbers': 'Coduri de piesă',
  'Make': 'Marcă',
  'Fits': 'Se potrivește la',
  'Number (part)': 'Cod',
  'Parts for {x}': 'Piese pentru {x}',
  'Off your wishlist, still in Parts': 'Scos din wishlist, rămâne la Piese',
  "This part isn't used anywhere else. Delete it?": 'Piesa nu mai e folosită nicăieri. O ștergi?',
} satisfies Record<string, string>

export const partsListEn: Partial<Record<keyof typeof partsList, Entry>> = {
  'Low (part)': 'Low', 'Number (part)': 'Number',
}
