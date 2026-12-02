import { describe, expect, it } from 'vitest';
import { FIRST_NAMES, SURNAMES, TEAM_NICKNAMES, TEAM_PLACES, randomPlayerName, randomSquadNames, randomTeamName } from './playerNames';
import { PRESET_TEAMS } from './presets';

describe('player names from the sample squads', () => {
  it('builds its pool from the sample squads', () => {
    expect(FIRST_NAMES.length).toBeGreaterThan(30);
    expect(SURNAMES.length).toBeGreaterThan(30);
  });

  it('makes eleven different names for a new squad, all first name and surname from the pool', () => {
    const names = randomSquadNames();
    expect(new Set(names).size).toBe(11);
    for (const n of names) {
      const [first, ...rest] = n.split(' ');
      expect(FIRST_NAMES).toContain(first);
      expect(SURNAMES).toContain(rest.join(' '));
    }
  });

  it('gives a name not already in the squad', () => {
    const squad = randomSquadNames();
    for (let i = 0; i < 50; i++) expect(squad).not.toContain(randomPlayerName(squad));
  });
});

describe('team names', () => {
  it('makes a place and a nickname, with a short code from the nickname', () => {
    for (let i = 0; i < 100; i++) {
      const { name, short } = randomTeamName();
      const [place, nick] = name.split(' ');
      expect(TEAM_PLACES).toContain(place);
      expect(TEAM_NICKNAMES).toContain(nick);
      expect([nick.slice(0, 3).toUpperCase(), nick.slice(0, 4).toUpperCase()]).toContain(short);
    }
  });

  it("never repeats another team's name or short code", () => {
    const teams = [...PRESET_TEAMS.map(({ name, short }) => ({ name, short }))];
    for (let i = 0; i < 12; i++) {
      const t = randomTeamName(teams);
      expect(teams.map((x) => x.name.toLowerCase())).not.toContain(t.name.toLowerCase());
      expect(teams.map((x) => x.short)).not.toContain(t.short);
      teams.push(t);
    }
  });
});
