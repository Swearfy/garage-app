import { Link } from 'react-router'
import { NoteBody, PageHead } from '../components/note'
import { tr } from '../i18n'

export const NotFoundPage = () => (
  <>
    <PageHead back="/" title={tr('Page not found')} />
    <NoteBody><Link to="/" className="btn btn-primary">{tr('Go to Garage')}</Link></NoteBody>
  </>
)
