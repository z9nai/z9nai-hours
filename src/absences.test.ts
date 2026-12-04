import { describe, expect, it } from 'vitest';
import { absenceDays, blocksBooking } from './absences';

describe('blocksBooking', () => {
  it('blocks a full day of Ferien or Krank, also as two halves', () => {
    expect(blocksBooking([{ type: 'ferien' }])).toBe(true);
    expect(blocksBooking([{ type: 'krank' }])).toBe(true);
    expect(blocksBooking([{ type: 'ferien', half: true }, { type: 'krank', half: true }])).toBe(true);
  });

  it('never blocks on a Feiertag, which still lowers the Soll', () => {
    expect(blocksBooking([{ type: 'feiertag' }])).toBe(false);
    expect(blocksBooking([{ type: 'feiertag', half: true }, { type: 'ferien', half: true }])).toBe(false);
    expect(absenceDays([{ type: 'feiertag' }])).toBe(1);
  });

  it('does not block a single half day or a free day', () => {
    expect(blocksBooking([{ type: 'ferien', half: true }])).toBe(false);
    expect(blocksBooking(undefined)).toBe(false);
  });
});
