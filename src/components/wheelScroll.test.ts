import { describe, expect, it } from 'vitest';
import { sidewaysTarget, type Box } from './wheelScroll';

type Node = Box & { ox: string; oy: string };
const node = (o: Partial<Node>, parent: Node | null = null): Node => ({
  scrollLeft: 0, scrollWidth: 100, clientWidth: 100, scrollHeight: 50, clientHeight: 50, ox: 'visible', oy: 'visible', parentElement: parent, ...o,
});
const style = (el: Box) => ({ overflowX: (el as Node).ox, overflowY: (el as Node).oy });

describe('mouse wheel on sideways strips', () => {
  const body = node({});
  const strip = node({ ox: 'auto', scrollWidth: 600, clientWidth: 300 }, body);
  const chip = node({}, strip);

  it('a chip inside a strip: the wheel scrolls the strip', () => {
    expect(sidewaysTarget(chip, 100, style, body)).toBe(strip);
  });
  it('at the strip’s end the page scrolls instead', () => {
    const end = node({ ox: 'auto', scrollWidth: 600, clientWidth: 300, scrollLeft: 300 }, body);
    expect(sidewaysTarget(node({}, end), 100, style, body)).toBeNull();
    expect(sidewaysTarget(node({}, end), -100, style, body)).toBe(end);
    const start = node({ ox: 'auto', scrollWidth: 600, clientWidth: 300, scrollLeft: 0 }, body);
    expect(sidewaysTarget(node({}, start), -100, style, body)).toBeNull();
  });
  it('a strip that fits (nothing to scroll) is ignored', () => {
    const fits = node({ ox: 'auto', scrollWidth: 300, clientWidth: 300 }, body);
    expect(sidewaysTarget(node({}, fits), 100, style, body)).toBeNull();
  });
  it('a vertical list under the pointer keeps the wheel (the hero grid)', () => {
    const grid = node({ oy: 'auto', scrollHeight: 2000, clientHeight: 500 }, strip);
    expect(sidewaysTarget(node({}, grid), 100, style, body)).toBeNull();
  });
  it('outside any strip: nothing', () => {
    expect(sidewaysTarget(node({}, body), 100, style, body)).toBeNull();
  });
});
