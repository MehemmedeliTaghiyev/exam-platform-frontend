import { useLocation } from 'react-router-dom';
import PrivacyChrome from '../components/privacy/PrivacyChrome';
import PrivacyDoc from '../components/privacy/PrivacyDoc';
import PrivacySearch from '../components/privacy/PrivacySearch';
import KeyLogin from '../components/privacy/KeyLogin';
import { DOC_BY_PATH } from '../components/privacy/content';
import '../components/privacy/privacy.css';

export default function Legal() {
  const { pathname } = useLocation();
  if (pathname === '/privacy/login') {
    return (
      <PrivacyChrome crumb={[{ to: '/privacy', label: 'Ana səhifə' }]}>
        <KeyLogin />
      </PrivacyChrome>
    );
  }
  const searching = pathname === '/privacy/search';
  const doc = DOC_BY_PATH[pathname] || DOC_BY_PATH['/privacy'];

  return (
    <PrivacyChrome
      banner={searching ? 'Axtarış' : null}
      crumb={searching
        ? [{ to: '/', label: 'Ana səhifə' }, { label: 'axtarış' }]
        : [{ to: '/', label: 'Ana səhifə' }, { label: doc.crumb }]}
    >
      {searching ? <PrivacySearch /> : <PrivacyDoc doc={doc} />}
    </PrivacyChrome>
  );
}
