import { Link } from 'react-router'
import { TopBar } from '../components/ui'

export function NotFoundPage() {
  return (
    <>
      <TopBar title="Page not found" />
      <div className="px-4"><Link to="/" className="btn btn-primary">Go to Garage</Link></div>
    </>
  )
}
