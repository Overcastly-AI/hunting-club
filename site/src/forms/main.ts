// The site forms' script (bundled by `vite build --mode client`, self-hosted, on every page:
// the footer has the short beta list form). A module script runs after the page is parsed.
import './noEval';
import { presetBetaForm, setUpForms } from './forms';

setUpForms(document, (url, init) => fetch(url, { ...init, credentials: 'omit' }));
// A beta link opened from this page (the header's on /download) changes only the fragment.
const preset = () => presetBetaForm(document, location.href);
preset();
addEventListener('hashchange', preset);
