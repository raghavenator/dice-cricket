import { OnlineError, text, MAX_NICKNAME } from './validate';

/**
 * Online names are an animal from this list and four numbers ("Tiger 0427"), so nobody can pick an inappropriate
 * name and they're still fun. Checked on the server too (a hand-made request can't get round it).
 */
export const ANIMALS = [
  'Tiger', 'Lion', 'Panda', 'Eagle', 'Falcon', 'Shark', 'Dolphin', 'Wolf', 'Fox', 'Bear',
  'Koala', 'Kangaroo', 'Zebra', 'Giraffe', 'Rhino', 'Hippo', 'Cheetah', 'Leopard', 'Jaguar', 'Panther',
  'Otter', 'Owl', 'Hawk', 'Penguin', 'Elephant', 'Gorilla', 'Lynx', 'Bison', 'Cobra', 'Turtle',
  'Camel',
] as const;
export type Animal = (typeof ANIMALS)[number];

/** Shown beside each animal in the list. */
export const ANIMAL_EMOJI: Record<Animal, string> = {
  Tiger: '🐯', Lion: '🦁', Panda: '🐼', Eagle: '🦅', Falcon: '🪶', Shark: '🦈', Dolphin: '🐬', Wolf: '🐺', Fox: '🦊', Bear: '🐻',
  Koala: '🐨', Kangaroo: '🦘', Zebra: '🦓', Giraffe: '🦒', Rhino: '🦏', Hippo: '🦛', Cheetah: '🐆', Leopard: '🐆', Jaguar: '🐆', Panther: '🐈‍⬛',
  Otter: '🦦', Owl: '🦉', Hawk: '🪽', Penguin: '🐧', Elephant: '🐘', Gorilla: '🦍', Lynx: '🐱', Bison: '🦬', Cobra: '🐍', Turtle: '🐢',
  Camel: '🐫',
};

export const NAME_DIGITS = 4;
const NAME = /^([A-Za-z]+) (\d{4})$/;

export const playerName = (animal: Animal, digits: string) => `${animal} ${digits}`;

/** The animal and numbers in a name, or null if it isn't one. */
export function splitName(name: string): { animal: Animal; digits: string } | null {
  const m = NAME.exec(name.trim());
  if (!m) return null;
  const animal = ANIMALS.find((a) => a === m[1]);
  return animal ? { animal, digits: m[2] } : null;
}

/** A new name: an animal from the list and four numbers. Throws OnlineError otherwise. */
export function parsePlayerName(v: unknown): string {
  const s = text(v, MAX_NICKNAME, 'Your name');
  const parts = splitName(s);
  if (!parts) throw new OnlineError('Pick an animal and four numbers');
  return playerName(parts.animal, parts.digits);
}

/** A random name, for the 🎲 button and the computer opponents. */
export function randomName(rng: () => number = Math.random): string {
  const animal = ANIMALS[Math.floor(rng() * ANIMALS.length)];
  const digits = String(Math.floor(rng() * 10 ** NAME_DIGITS)).padStart(NAME_DIGITS, '0');
  return playerName(animal, digits);
}
