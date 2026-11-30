import { BALLS_PER_OVER, currentInnings, getTeam } from '../engine/match';
import { bowlingCard, formatOvers } from '../engine/stats';
import type { Ball, MatchState } from '../engine/types';
import { ballLabel, ballTitle } from './Scorecard';
import { ScoreTicker, type ScoreFlashKind } from './ScoreTicker';
import { creaseBatters, inkOn, lastName, versusLine } from './versusLine';

function OverDie({ b, last }: { b: Ball; last: boolean }) {
  const kind = b.wicket ? 'w' : b.runs === 0 ? 'dot' : b.runs === 4 ? 'four' : b.runs === 6 ? 'six' : 'run';
  return (
    <span className={`vs-ball vs-ball-${kind} ${last ? 'vs-ball-new' : ''}`} title={ballTitle(b)}>
      {ballLabel(b)}
    </span>
  );
}

interface Props {
  m: MatchState;
  /** What to call the match on the board in place of "N-over match", e.g. "Super Over". */
  name?: string;
  /** The latest four, six or wicket: glows the board and counts the score on. */
  flash: { id: number; kind: ScoreFlashKind } | null;
}

/**
 * The scoreboard over the top of the 3D stage, in both games: like a versus screen, with the batting side's tag
 * and score on the left, the bowling side (and the target) on the right, a bar filling towards the target (or
 * through the overs), and a strip of player cards underneath: the batters (striker lit, with a bat), the bowler
 * and this over's balls as little dice.
 */
export function VersusScoreboard({ m, name, flash }: Props) {
  const inn = currentInnings(m);
  const idx = m.innings.length - 1;
  const bat = getTeam(m, inn.battingTeamId);
  const bowl = getTeam(m, inn.bowlingTeamId);
  const line = versusLine(m, name);
  const batters = creaseBatters(m);
  // Keep showing the over just completed until the first ball of the next one.
  const overNo = Math.floor(Math.max(0, inn.legalBalls - 1) / BALLS_PER_OVER);
  const over = inn.balls.filter((b) => b.over === overNo);
  const bowler = inn.bowlerId ? bowlingCard(m, idx).find((r) => r.playerId === inn.bowlerId) : undefined;
  return (
    <section
      className="scoreboard vs-board"
      style={{ ['--team' as string]: bat.color, ['--team-ink' as string]: inkOn(bat.color), ['--opp' as string]: bowl.color, ['--opp-ink' as string]: inkOn(bowl.color) }}
    >
      {flash && <span key={flash.id} className={`sb-glow sb-glow-${flash.kind}`} aria-hidden />}
      <div className="vs-top">
        <span className="vs-tag vs-tag-bat" title={`${bat.name} (batting)`}>{bat.short}</span>
        <span className="vs-score">
          <ScoreTicker runs={inn.runs} wickets={inn.wickets} inningsKey={idx} flash={flash} />
        </span>
        <span className="vs-mid">
          <span className="vs-info">
            {line.info.map((t, i) => (
              <span key={i} className={i > 0 ? 'vs-info-extra' : undefined}>{t}</span>
            ))}
          </span>
          <span className={`vs-main ${line.chasing ? 'vs-main-chase' : ''}`} aria-live="polite">{line.main}</span>
        </span>
        <span className={`vs-target ${line.target === null ? 'vs-target-none' : ''}`} title={line.target !== null ? `Target ${line.target}` : undefined}>
          {line.target ?? '–'}
        </span>
        <span className="vs-tag vs-tag-bowl" title={`${bowl.name} (bowling)`}>{bowl.short}</span>
      </div>
      {line.progress !== null && (
        <div className="vs-bar" aria-hidden>
          <span className="vs-bar-fill" style={{ width: `${Math.round(line.progress * 1000) / 10}%` }} />
        </div>
      )}
      <div className="vs-strip">
        {batters.map((p) => (
          <span key={p.id} className={`vs-card ${p.onStrike ? 'vs-card-on' : 'vs-card-off'}`} title={`${p.full}${p.onStrike ? ' (on strike)' : ''}: ${p.runs} off ${p.balls}`}>
            {p.onStrike && <span className="vs-card-icon" aria-hidden>🏏</span>}
            <span className="vs-card-name">{p.name}</span>
            <span key={p.runs} className="vs-card-runs">{p.runs}</span>
            <span className="vs-card-small">({p.balls})</span>
          </span>
        ))}
        <span className="vs-strip-gap" />
        {bowler && (
          <span className="vs-card vs-card-bowl" title={`Bowling: ${bowler.name} ${formatOvers(bowler.balls)}-${bowler.maidens}-${bowler.runs}-${bowler.wickets}`}>
            <span className="vs-card-icon" aria-hidden>🎯</span>
            <span className="vs-card-name">{lastName(bowler.name)}</span>
            <span className="vs-card-figs vs-card-full">{formatOvers(bowler.balls)}-{bowler.maidens}-{bowler.runs}-{bowler.wickets}</span>
            <span className="vs-card-figs vs-card-short">{bowler.wickets}-{bowler.runs}</span>
          </span>
        )}
        <span className="vs-over" aria-label="This over">
          {over.map((b, i) => <OverDie key={i} b={b} last={i === over.length - 1} />)}
          {Array.from({ length: Math.max(0, BALLS_PER_OVER - over.length) }, (_, i) => (
            <span key={`e${i}`} className="vs-ball vs-ball-empty" />
          ))}
        </span>
      </div>
    </section>
  );
}
