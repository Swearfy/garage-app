import { Link } from 'react-router'
import { TopBar } from '../components/ui'
import { tr } from '../i18n'

export function NotFoundPage() {
  return (
    <>
      <TopBar title={tr('Page not found')} />
      <div className="px-4"><Link to="/" className="btn btn-primary">{tr('Go to Garage')}</Link></div>
    </>
  )
}
