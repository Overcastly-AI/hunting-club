// The public site's build (npm run build -w @huntclub/site) for the job tests.
import { resolve } from 'node:path';
import { serveSite } from '../site/scripts/serveSite';
import { originOf, SERVERS } from './servers';

void serveSite(resolve('..', 'site', 'dist'), SERVERS.site.port).then(() =>
  console.log(originOf('site')),
);
