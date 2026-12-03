// The phone header menu's script (bundled by `vite build --mode client`, self-hosted, on
// every page). A module script runs after the page is parsed, so the header exists.
import { setUpMenu } from './menu';

setUpMenu(document, (query) => matchMedia(query));
