import { describe, expect, it } from 'vitest';
import { ANIMALS, ANIMAL_EMOJI, parsePlayerName, randomName, splitName } from './names';
import { BOT_NAMES } from './room';
import { OnlineError, MAX_NICKNAME } from './validate';
import { PROTOCOL_VERSION, parseClientMessage } from './protocol';

const TOKEN = 'a'.repeat(32);

describe('online names: an animal and four numbers', () => {
  it('has 31 different animals, each with an emoji, all short enough', () => {
    expect(ANIMALS).toHaveLength(31);
    expect(new Set(ANIMALS).size).toBe(31);
    for (const a of ANIMALS) {
      expect(ANIMAL_EMOJI[a]).toBeTruthy();
      expect(`${a} 0000`.length).toBeLessThanOrEqual(MAX_NICKNAME);
    }
  });

  it('accepts an animal from the list and four numbers', () => {
    expect(parsePlayerName('Tiger 0427')).toBe('Tiger 0427');
    expect(parsePlayerName('  Kangaroo 9999 ')).toBe('Kangaroo 9999');
    expect(splitName('Owl 0001')).toEqual({ animal: 'Owl', digits: '0001' });
  });

  it('refuses anything else', () => {
    for (const bad of ['Raj', 'Tiger', 'Tiger 123', 'Tiger 12345', 'Tiger12345', 'tiger 1234', 'Unicorn 1234', 'Tiger 12a4', 'Tiger  1234', '', 42, null])
      expect(() => parsePlayerName(bad), String(bad)).toThrow(OnlineError);
  });

  it('makes valid random names, and the computer opponents have valid names', () => {
    for (let i = 0; i < 200; i++) expect(() => parsePlayerName(randomName())).not.toThrow();
    for (const n of BOT_NAMES) expect(parsePlayerName(n)).toBe(n);
  });

  it('turns away a hello with any other name', () => {
    expect(() => parseClientMessage(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, token: TOKEN, nickname: 'Raj' }))).toThrow('Pick an animal');
    expect(parseClientMessage(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, token: TOKEN, nickname: 'Lion 0007' }))).toMatchObject({ nickname: 'Lion 0007' });
  });
});
