import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { errorProps, errorText, errorWhere, ERRORS, reportError, resetErrorReporting } from './errors';
import { resetTracking, setProviders } from './index';

describe('error reports carry no personal data', () => {
  it('the text keeps words only: digits, links and quoted values are cut', () => {
    expect(errorText('Match 9104712429 not found for account 841655458')).toBe('Match # not found for account #');
    expect(errorText('fetch https://api.opendota.com/api/players/123 failed')).toBe('fetch <url> failed');
    expect(errorText('Cannot read "Вытащи , я перну" of undefined')).toBe('Cannot read <q> of undefined');
    expect(errorText('x'.repeat(100))).toHaveLength(ERRORS.text);
  });
  it('the place is the bundle file and line, not a URL', () => {
    expect(errorWhere('at f (https://lastpick.pro/assets/MatchPage-ab12.js:3:1200)')).toBe('MatchPage-ab12.js:3');
    expect(errorWhere('https://lastpick.pro/assets/index-x.js', 7)).toBe('index-x.js:7');
    expect(errorWhere(undefined)).toBe('unknown');
  });
  it('a full report', () => {
    const e = new TypeError('Cannot read properties of undefined (reading \'goldT\') at slot 7');
    e.stack = 'TypeError: …\n    at x (https://lastpick.pro/assets/MatchPage-ab12.js:3:99)';
    expect(errorProps('error', e, 'match')).toEqual({ kind: 'error', type: 'TypeError', where: 'MatchPage-ab12.js:3', page: 'match', text: 'Cannot read properties of undefined (rea' });
  });
});

describe('reporting', () => {
  const sent: { e: string; p: Record<string, unknown> }[] = [];
  beforeEach(() => { sent.length = 0; setProviders([{ name: 'rec', track: (e, p) => sent.push({ e, p }) }]); resetTracking(); resetErrorReporting(); });
  afterEach(() => setProviders(null));
  it('the same error once; at most five per page', () => {
    // the same error from the same place (a re-render throwing again)
    const boom = () => new Error('boom');
    for (let i = 0; i < 3; i++) reportError('error', boom());
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 10; i++) reportError('rejection', new Error(`other ${'x'.repeat(i)}`));
    expect(sent).toHaveLength(ERRORS.perPage);
    expect(sent[0]).toMatchObject({ e: 'app_error', p: { kind: 'error', type: 'Error', text: 'boom' } });
  });
});
