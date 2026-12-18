// The /join and forms scripts as the client build bundles them: no page art in /join, and the forms
// with only the shared schema on zod/mini. The scripts themselves: bundles.test.ts.
import { gzipSync } from 'node:zlib';
import { MAX_FORMS_SCRIPT_GZIP, MAX_JOIN_SCRIPT_GZIP, useClientChunks } from './clientScripts';

describe('client scripts', () => {
  const { chunk } = useClientChunks();

  it('keep the /join script small, with no page art or icons in it', () => {
    const join = chunk('join');
    expect(join.moduleIds.filter((id) => /dawn|aerial|lucide/i.test(id))).toEqual([]);
    expect(gzipSync(join.code).length).toBeLessThanOrEqual(MAX_JOIN_SCRIPT_GZIP);
  });

  it('keep the forms script small: the forms, the shared schema, zod/mini, the app constants and the error copy shape', () => {
    const forms = chunk('forms');
    const outside = forms.moduleIds.filter(
      (id) =>
        !/\/site\/src\/forms\//.test(id) &&
        !/\/packages\/shared\/src\/(app|site\/siteForms|usStates|time|schemaRuntime|copy\/errorCopy)\.ts$/.test(
          id,
        ) &&
        !/\/node_modules\/zod\/v4\/(core|mini)\//.test(id),
    );
    expect(outside).toEqual([]);
    expect(gzipSync(forms.code).length).toBeLessThanOrEqual(MAX_FORMS_SCRIPT_GZIP);
  });
});
