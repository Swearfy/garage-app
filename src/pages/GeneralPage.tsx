import { TopBar } from '../components/ui'
import { VehicleBoard } from '../components/VehicleBoard'
import { GENERAL } from '../lib/board'

/** Board for ideas and jobs not tied to a vehicle (Anya 22:12). */
export function GeneralPage() {
  return (
    <>
      <TopBar title="General" sub="Not tied to a vehicle" back="/" />
      <VehicleBoard vehicleId={GENERAL} />
    </>
  )
}
