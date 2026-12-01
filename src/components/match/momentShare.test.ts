import { describe, expect, it } from 'vitest';
import { momentLink } from './momentShare';

describe('moment link', () => {
  it('opens Moments with the event pinned, in the language — and carries no player', () => {
    expect(momentLink('https://lastpick.pro', 'en', 9100000001, 'fight-1361')).toBe('https://lastpick.pro/?match=9100000001&view=moments&event=fight-1361');
    expect(momentLink('https://lastpick.pro', 'ru', 9100000001, 'death-1832-7')).toBe('https://lastpick.pro/ru/?match=9100000001&view=moments&event=death-1832-7');
    expect(momentLink('https://lastpick.pro', 'en', 1, 'x')).not.toMatch(/me=|player|profile/);
  });
});
