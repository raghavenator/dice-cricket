/**
 * What the stage says between innings: "You made 42 runs" (online, when you batted first) or
 * "Coastal Cobras made 42 runs". Shared by the offline and online match screens.
 */
export function firstInningsLine(who: string, runs: number): string {
  return `${who} made ${runs} run${runs === 1 ? '' : 's'}`;
}
