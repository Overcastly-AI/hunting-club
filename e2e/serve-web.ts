// The web admin's kit build (npm run build:kit -w @huntclub/web) for the job tests: the demo
// over the seeded club (src/demo) is in the kit build only, never in production.
import { resolve } from 'node:path';
import { serveKit } from '../web/scripts/kitServer';
import { originOf, SERVERS } from './servers';

void serveKit(resolve('..', 'web'), SERVERS.web.port).then(() => console.log(originOf('web')));
