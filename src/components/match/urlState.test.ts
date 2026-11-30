import { describe, expect, it } from 'vitest';
import { meForUrl, meOnPop } from './urlState';

describe('me in the address', () => {
  it('while loading: the address keeps its me', () => {
    expect(meForUrl({ loaded: false, resolved: false, meParam: '111', inUrl: '222' })).toBe('222');
    expect(meForUrl({ loaded: false, resolved: false, meParam: '111', inUrl: null })).toBeNull();
  });
  it('a chosen player is written', () => {
    expect(meForUrl({ loaded: true, resolved: true, meParam: '111', inUrl: null })).toBe('111');
  });
  it('an explicit "Everyone" removes me — the link it was opened with does not bring it back', () => {
    expect(meForUrl({ loaded: true, resolved: false, meParam: null, inUrl: '222' })).toBeNull();
  });
  it('a stored player who is not in this match is not written', () => {
    expect(meForUrl({ loaded: true, resolved: false, meParam: '111', inUrl: null })).toBeNull();
  });
  it('Back / Forward: the restored address wins; without me there, the stored player', () => {
    expect(meOnPop('222', '111')).toBe('222');
    expect(meOnPop(null, '111')).toBe('111');
    expect(meOnPop(null, null)).toBeNull();
  });
});
