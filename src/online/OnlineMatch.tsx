import { useCallback, useEffect, useRef, useState } from 'react';
import { MatchCharts } from '../components/Charts';
import { Commentary } from '../components/Commentary';
import { Die } from '../components/Die';
import { ScorecardOrderToggle } from '../components/ScorecardOrder';
import { BattingCard, BowlingCard, InningsTabs } from '../components/Scorecard';
import { BALLS_PER_OVER, bowlerOptions, currentInnings, getTeam, type BowlerOption } from '../engine/match';
import { battingCard, bowlingCard, formatOvers } from '../engine/stats';
import type { Ball, MatchState } from '../engine/types';
import { AutoToggles } from './AutoToggles';
import type { Auto, MatchEvent } from './events';
import { goHome } from './nav';
import { isBot, type RoomView, type SeatView } from './protocol';
import { BotMark } from './BotMark';
import { PICK_MS, ROLL_MS, suggestBowler } from './room';
import { isQuickMode, modeBatterOptions, modeBowlerOptions, suggestModeBowler, type Mode } from './modes';
import { Countdown, secondsLeft, useServerNow } from './time';
import { useOnline } from './useOnlineStore';
import { useHoverCards } from './useRecords';
import { useScorecardOrder } from './scorecardOrder';
import { applyEvent } from './events';
import { finalResult } from './finalResult';
import { MatchStage, usePrefersReducedMotion } from '../components/MatchStage';
import { GameplayPager, useMedia, type PagerSection } from '../components/GameplayPager';
import { useDeliveryTimeline } from '../components/useDeliveryTimeline';
import { firstInningsLine } from '../components/inningsBreak';
import { VersusScoreboard } from '../components/VersusScoreboard';
import { CommentaryFeed, GamePad, PadMore, PadSheet, PickList } from '../components/GamePad';
import { StageFinalOverlay } from '../components/StageFinalOverlay';
import { deliveryFor, waitingFor } from '../match3d/fromMatch';
import type { Kits } from '../match3d/kits';
import type { Speed } from '../match3d/timing';

// Ball clips use the 'online' timing, which fits inside BALL_GAP_MS and CHECK_GAP_MS in room.ts
// (checked in clipTiming.test.ts), so both players' clips finish before the next ball.

type FlashKind = 'four' | 'six' | 'wicket';

const nameOf = (m: MatchState, playerId: string) =>
  m.teams.flatMap((t) => t.players).find((p) => p.id === playerId)?.name ?? '?';

function describe(m: MatchState, b: Ball): string {
  const pre = `${nameOf(m, b.bowlerId)} to ${nameOf(m, b.batterId)}: `;
  if (b.roll1 !== 5) {
    const words: Record<number, string> = { 1: '1 run', 2: '2 runs', 3: '3 runs', 4: 'FOUR!', 6: 'SIX!' };
    return pre + words[b.runs];
  }
  if (!b.wicket) return `${pre}wicket check… ${b.roll2} — survives! Dot ball.`;
  const how = b.how === 'caught' ? `caught by ${nameOf(m, b.fielderId!)}` : b.how === 'lbw' ? 'LBW' : 'BOWLED';
  return `${pre}wicket check… ${b.roll2} — OUT! ${how}`;
}

const autoNote = (a?: Auto) => (a === 'timeout' ? ' (time ran out)' : '');

function commentaryFor(before: MatchState, after: MatchState, e: MatchEvent): string[] {
  if (e.type === 'bowler') return [`${nameOf(after, e.playerId)} to bowl${autoNote(e.auto)}`];
  if (e.type === 'batter') return [`${nameOf(after, e.playerId)} comes in${autoNote(e.auto)}`];
  if (e.type === 'forfeit') return [`🏆 ${after.result?.text}`];
  const i = before.innings.length - 1;
  const inn = after.innings[i];
  const lines = [describe(after, inn.balls[inn.balls.length - 1])];
  if (inn.done) {
    lines.push(`End of innings — ${getTeam(after, inn.battingTeamId).name} ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls)} ov)`);
    const next = after.innings[i + 1];
    if (next?.target != null) lines.push(`${getTeam(after, next.battingTeamId).name} need ${next.target} to win`);
  }
  if (after.result) lines.push(`🏆 ${after.result.text}`);
  return lines;
}

export function OnlineMatch() {
  const view = useOnline((s) => s.view)!;
  const m = useOnline((s) => s.match)!;
  const queue = useOnline((s) => s.queue);
  const clock = useOnline((s) => s.clock)!;
  const shownSeq = useOnline((s) => s.shownSeq);
  const status = useOnline((s) => s.status);
  const toast = useOnline((s) => s.toast);
  const send = useOnline((s) => s.send);
  const saved = useOnline((s) => s.saved);
  const advance = useOnline((s) => s.advance);
  const now = useServerNow();

  const [d1, setD1] = useState<{ v: number | null; id: number }>({ v: null, id: 0 });
  const [d2, setD2] = useState<{ v: number | null; id: number }>({ v: null, id: 0 });
  const [showCheck, setShowCheck] = useState(false);
  const [diceMs, setDiceMs] = useState({ d1: 0, d2: 0 });
  const [stageKits, setStageKits] = useState<Kits | null>(null);
  const tl = useDeliveryTimeline();
  const reduced = usePrefersReducedMotion();
  const wide = useMedia('(min-width: 900px)');
  const [commentary, setCommentary] = useState<string[]>([]);
  const [flash, setFlash] = useState<{ id: number; kind: FlashKind; sub: string } | null>(null);
  const [viewIdx, setViewIdx] = useState<number | null>(null);
  const [order, setOrder] = useScorecardOrder();

  // ---------- Playing out what the server sent ----------

  const head = queue[0];
  useEffect(() => {
    if (!head) return;
    const apply = () => {
      const before = useOnline.getState().match;
      advance();
      const after = useOnline.getState().match;
      if (head.kind !== 'event' || !before || !after || before === after) return;
      const newestFirst = commentaryFor(before, after, head.event).reverse();
      setCommentary((c) => [...newestFirst, ...c].slice(0, 30));
      if (head.event.type !== 'ball') return;
      const i = before.innings.length - 1;
      const ball = after.innings[i].balls[after.innings[i].balls.length - 1];
      if (!ball.wicket && ball.runs !== 4 && ball.runs !== 6) return;
      const row = battingCard(after, i).find((r) => r.playerId === ball.batterId);
      const sub = !row ? ''
        : ball.wicket ? `${row.name} ${row.dismissal} · ${row.runs} (${row.balls})`
        : `${row.name} · ${row.runs}* (${row.balls})`;
      setFlash((f) => ({ id: (f?.id ?? 0) + 1, kind: ball.wicket ? 'wicket' : ball.runs === 6 ? 'six' : 'four', sub }));
    };
    if (head.kind !== 'event' || head.event.type !== 'ball') {
      apply();
      return;
    }
    const { roll1, roll2 } = head.event.rolls;
    // Nobody is watching, or we have fallen behind: catch up without the animation.
    const behind = useOnline.getState().queue.filter((q) => q.kind === 'event' && q.event.type === 'ball').length > 2;
    const speed: Speed = document.hidden || behind ? 'instant' : reduced ? 'reduced' : 'online';
    // Preview the ball (applyEvent is pure) so the 3D clip shows exactly what the server rolled.
    // Both players build it from the same state, so they see the same shot.
    const before = useOnline.getState().match;
    let d: ReturnType<typeof deliveryFor> = null;
    try {
      d = before ? deliveryFor(before, applyEvent(before, head.event), speed) : null;
    } catch {
      d = null; // out of step: advance() will resync
    }
    if (!d) {
      apply();
      return;
    }
    const timeline = d.timeline;
    setShowCheck(false);
    setDiceMs({ d1: timeline.die1At, d2: timeline.die2At !== null ? timeline.die2At - timeline.die1At : 0 });
    setD1((x) => ({ v: roll1, id: x.id + 1 }));
    setStageKits(d.kits);
    tl.start({
      key: d.key,
      plan: d.plan,
      timeline,
      numbers: d.numbers,
      onCheck: roll2 !== undefined ? () => {
        setShowCheck(true);
        setD2((x) => ({ v: roll2, id: x.id + 1 }));
      } : undefined,
      onResult: apply,
    });
    // A snapshot replaced the queue: drop this ball's timers (the stage keeps its last frame).
    return () => tl.cancel(true);
  }, [head, advance]);

  // ---------- What I can do now ----------

  const busy = queue.length > 0;
  // Once the last ball's clip has had its moment, put "YOU WON / YOU LOST" over the field.
  const ended = !!m.result && !busy;
  const [showFinal, setShowFinal] = useState(false);
  // Between innings (before the second innings' first ball), say what the first innings made, after the same pause.
  const atBreak = m.innings.length === 2 && m.innings[1].balls.length === 0 && !m.result && !busy;
  const [showBreak, setShowBreak] = useState(false);
  useEffect(() => {
    if (!atBreak) {
      setShowBreak(false);
      return;
    }
    const t = window.setTimeout(() => setShowBreak(true), 1200);
    return () => window.clearTimeout(t);
  }, [atBreak]);
  useEffect(() => {
    if (!ended) {
      setShowFinal(false);
      return;
    }
    const t = window.setTimeout(() => setShowFinal(true), 1200);
    return () => window.clearTimeout(t);
  }, [ended]);
  const me = view.you === 'host' ? view.host : view.guest!;
  const opponent = view.you === 'host' ? view.guest! : view.host;
  const live = view.phase === 'playing' && !m.result;
  const turn = live && !busy ? clock.turn : null;
  const mine = turn?.seat === view.you;
  // Picks are quick, so the list takes the place of the roll buttons.
  const picking =
    mine && !clock.paused && ((turn?.kind === 'bowler' && !me.auto.bowler) || (turn?.kind === 'batter' && !me.auto.batter));
  useHoverCards(me.ownerId, saved);
  // Block a second click until the server has answered the first.
  const [asked, setAsked] = useState<{ seq: number; at: number; toast?: number } | null>(null);
  const waiting = asked !== null && asked.seq === shownSeq && asked.toast === toast?.id && Date.now() - asked.at < 3000;
  const ask: typeof send = useCallback(
    (msg) => {
      setAsked({ seq: shownSeq, at: Date.now(), toast: toast?.id });
      send(msg);
    },
    [send, shownSeq, toast?.id],
  );
  const canRoll = mine && turn?.kind === 'roll' && !me.auto.roll && !clock.paused && status === 'open' && !waiting && now >= clock.nextBallAt;
  const rollRef = useRef(() => {});
  rollRef.current = () => {
    if (canRoll) ask({ t: 'roll' });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.code !== 'Space' || ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(tag)) return;
      e.preventDefault();
      rollRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---------- Scoreboard ----------

  const inn = currentInnings(m);
  const curIdx = m.innings.length - 1;
  const shownIdx = viewIdx ?? curIdx;
  const batTeam = getTeam(m, inn.battingTeamId);
  const batting = batTeam.id.startsWith(`${me.ownerId}/`);

  // Leaving a live match forfeits it, so it asks first, in the game itself: some browsers (in-app ones especially)
  // block confirm() pop-ups and answer "Cancel", which left the button doing nothing.
  const [askLeave, setAskLeave] = useState(false);
  const leaveNow = () => void useOnline.getState().leave().then(goHome);
  const leave = () => (live ? setAskLeave(true) : leaveNow());
  useEffect(() => {
    if (!live) setAskLeave(false);
  }, [live]);

  const waitingNow = waitingFor(m);
  const final = showFinal && m.result ? finalResult(m.result, me.ownerId) : null;
  const rollLabel = me.auto.roll ? 'Auto roll is on' : busy ? 'Rolling…' : '🎲 Roll';

  // Scoreboard (the big FOUR!/SIX!/OUT! label shows on the 3D stage)
  // A Super Over is called that on the board, numbered after a tie.
  const boardName = view.mode === 'super' ? (view.superOver > 1 ? `Super Over ${view.superOver}` : 'Super Over') : undefined;
  const scoreboard = <VersusScoreboard m={m} name={boardName} flash={flash} />;

  const dice = (
    <div className="play-dice" title="1·2·3·4·6 = runs | 5 = wicket check (4+ out, 3 or less dot)">
      <Die value={d1.v} rollId={d1.id} duration={diceMs.d1} size={wide ? 87 : 63} />
      <span className={`die-slot ${showCheck ? '' : 'die-slot-off'}`} title="Wicket check">
        <Die value={d2.v} rollId={d2.id} duration={diceMs.d2} size={wide ? 69 : 51} tone="check" dim={!showCheck} />
      </span>
    </div>
  );
  const showRoll = live && batting && !picking;
  const rollButton = (
    <button className="pad-roll" disabled={!canRoll} onClick={() => rollRef.current()} title="Roll (Space)">
      <span className={`pad-roll-label ${!me.auto.roll && busy ? 'pad-roll-long' : ''}`}>{me.auto.roll ? 'Auto' : busy ? 'Rolling' : 'Roll'}</span>
    </button>
  );
  const pickTimer = turn && clock.deadline !== null ? { ms: clock.deadline - now, key: clock.deadline } : undefined;
  const lastBall = inn.balls[inn.balls.length - 1];
  const outName = lastBall?.wicket ? batTeam.players.find((p) => p.id === lastBall.batterId)?.name : undefined;

  const stageSection = (
    <div className="play">
      <MatchStage
        className="play-stage"
        delivery={tl.delivery}
        kits={(tl.delivery && stageKits) || waitingNow.kits}
        idleNumbers={waitingNow.numbers}
        onSkip={() => {
          setDiceMs({ d1: 0, d2: 0 });
          tl.skip();
        }}
      >
        {showBreak && !final && (
          <div className="stage-final stage-final-break" role="status">
            <span className="stage-final-title stage-final-long">
              {firstInningsLine(
                m.innings[0].battingTeamId.startsWith(`${me.ownerId}/`) ? 'You' : getTeam(m, m.innings[0].battingTeamId).name,
                m.innings[0].runs,
              )}
            </span>
            {m.innings[1].target !== null && <span className="stage-final-margin">Target {m.innings[1].target}</span>}
          </div>
        )}
        {final && <StageFinalOverlay final={final} />}
      </MatchStage>
      <div className="play-top">
        <div className="play-top-main">
          {scoreboard}
          <div className="on-players small">
            <PlayerTag seat={me} side="me" />
            {live && (
              <span className={`on-role on-role-${batting ? 'bat' : 'bowl'}`} aria-live="polite">
                <span aria-hidden>{batting ? '🏏' : '🎯'}</span>
                <span className="on-role-long">{batting ? "You're batting" : "You're bowling"}</span>
                <span className="on-role-short">{batting ? 'Batting' : 'Bowling'}</span>
              </span>
            )}
            <PlayerTag seat={opponent} side="them" />
          </div>
          {/* Once the result panel is up it has this button; until then (the last ball's clip) it floats here. */}
          {!live && !(m.result && !busy) && <button className="btn play-home play-leave-big on-home-btn" onClick={leave}>← Online home</button>}
        </div>
      </div>
      <GamePad
        dice={dice}
        sheet={
          askLeave && live ? (
            <PadSheet tone="wicket" kicker="Leave match" title="Leave and forfeit?">
              <p className="pad-sheet-note">{opponent.nickname} wins the match if you leave now.</p>
              <div className="pad-sheet-actions">
                <button className="btn" onClick={() => setAskLeave(false)} autoFocus>Keep playing</button>
                <button className="btn btn-danger" onClick={leaveNow}>Leave match</button>
              </div>
            </PadSheet>
          ) : m.result && !busy ? (
            <ResultBanner view={view} m={m} onHome={leave} />
          ) : live && picking && turn?.kind === 'bowler' ? (
            <BowlerPicker m={m} {...bowlerChoice(m, view, me.ownerId)} disabled={waiting} timer={pickTimer} onPick={(playerId) => ask({ t: 'chooseBowler', playerId })} />
          ) : live && picking && turn?.kind === 'batter' ? (
            <BatterPicker m={m} mode={view.mode} out={outName} disabled={waiting} timer={pickTimer} onPick={(playerId) => ask({ t: 'chooseBatter', playerId })} />
          ) : null
        }
        feed={
          <>
            {view.mode === 'super' && view.superOver > 1 && !m.innings[0].balls.length && (
              <div className="on-super-again" role="status">Tied! Super Over {view.superOver}</div>
            )}
            <CommentaryFeed lines={commentary} max={wide ? 3 : 2} empty={`${m.tossText}.`} />
            {live && <TurnBanner view={view} busy={busy} />}
            {live && clock.paused && clock.claimAt !== null && (
              <button className="btn pad-claim" disabled={now < clock.claimAt} onClick={() => ask({ t: 'claimWin' })}>
                {now < clock.claimAt ? `Claim the win in ${secondsLeft(clock.claimAt, now)}s` : 'Claim the win'}
              </button>
            )}
          </>
        }
        actions={
          live && (
            <>
              <PadMore label="Auto settings and leave">
                <AutoToggles auto={me.auto} show={['roll', 'batter', 'bowler']} />
                <button className="btn btn-ghost btn-sm play-forfeit" data-close onClick={leave}>Leave match (forfeit)</button>
              </PadMore>
              {/* Off: gold, glowing and shining to invite a tap (as offline). On: plain, so it does not distract from play. */}
              <button
                className={`pad-btn pad-auto ${me.auto.roll ? 'pad-auto-on' : 'play-auto'}`}
                aria-pressed={me.auto.roll}
                title={me.auto.roll ? 'Auto roll is on: tap to stop' : 'Rolls for you when you are batting'}
                onClick={() => send({ t: 'setAuto', what: 'roll', on: !me.auto.roll })}
              >
                {me.auto.roll ? (
                  <>
                    <span className="pad-live" aria-hidden />
                    <span className="pad-auto-label">Auto</span>
                    <span className="pad-auto-pause" aria-hidden><i /><i /></span>
                  </>
                ) : (
                  <>
                    <span className="play-auto-shine" aria-hidden />
                    <span className="play-auto-icon" aria-hidden>▶</span> Auto
                  </>
                )}
              </button>
              {showRoll && rollButton}
            </>
          )
        }
      />
    </div>
  );

  const tabs = (
    <div className="pager-head">
      <InningsTabs m={m} value={shownIdx} onChange={(i) => setViewIdx(i === curIdx ? null : i)} />
      <ScorecardOrderToggle value={order} onChange={setOrder} />
    </div>
  );
  const tables: PagerSection = {
    id: 'tables', label: 'Scorecard', scroll: true,
    content: (
      <div className="pager-inner">
        {tabs}
        <BattingCard m={m} idx={shownIdx} />
        <BowlingCard m={m} idx={shownIdx} />
        <h3 className="pager-sub">Commentary</h3>
        <Commentary lines={commentary} empty={<p className="muted small">{m.tossText}.</p>} />
      </div>
    ),
  };
  const graphs: PagerSection = {
    id: 'graphs', label: 'Graphs', scroll: true,
    content: <div className="pager-inner">{tabs}<MatchCharts m={m} idx={shownIdx} /></div>,
  };

  return (
    <GameplayPager
      sections={[{ id: 'play', label: 'Match', content: stageSection }, ...(order === 'tables-first' ? [tables, graphs] : [graphs, tables])]}
      fab={showRoll && <button className="btn btn-primary btn-roll pager-roll" disabled={!canRoll} onClick={() => rollRef.current()} title="Space">{rollLabel}</button>}
    />
  );
}

function TurnBanner({ view, busy }: { view: RoomView; busy: boolean }) {
  const clock = useOnline((s) => s.clock)!;
  const status = useOnline((s) => s.status);
  const opponent = view.you === 'host' ? view.guest! : view.host;
  if (status !== 'open') return <div className="on-turn">Reconnecting…</div>;
  if (clock.paused) return <div className="on-turn">Paused. Waiting for {opponent.nickname} to reconnect…</div>;
  // Nothing to say (the controls sit in fixed places, so nothing needs holding open).
  const idle = null;
  if (busy || !clock.turn) return idle;
  const mine = clock.turn.seat === view.you;
  const { kind } = clock.turn;
  const { auto } = mine ? (view.you === 'host' ? view.host : view.guest!) : opponent;
  // Left to the game, so it is about to happen: nothing to say and nothing to count.
  if ((kind === 'roll' || kind === 'batter' || kind === 'bowler') && auto[kind]) return idle;
  const doing: Record<string, [string, string]> = {
    bowler: ['Pick your bowler', 'Other player is picking a bowler'],
    batter: ['Pick your next batter', 'Other player is picking the next batter'],
    roll: ['Your roll', `${opponent.nickname} to roll`],
  };
  const [me, them] = doing[kind] ?? ['', ''];
  const picking = kind !== 'roll';
  return (
    <div className={`on-turn ${mine ? 'on-mine' : ''} ${picking ? 'on-picking' : ''}`}>
      <span aria-live="polite">{mine ? me : them}</span>
      <Countdown to={clock.deadline} max={(picking ? PICK_MS : ROLL_MS) / 1000} />
    </div>
  );
}

/**
 * A player's tag over the field: a badge in their team's colour with their initial (and whether they are
 * connected), their name, and a chip: YOU on yours, BOT or AUTO on the opponent's. Yours sits on the left,
 * theirs mirrored on the right.
 */
function PlayerTag({ seat, side }: { seat: SeatView; side: 'me' | 'them' }) {
  const color = seat.team?.color ?? '#3a6ea5';
  const chip = side === 'me' ? 'YOU' : isBot(seat.ownerId) ? null : seat.auto.roll ? 'AUTO' : null;
  return (
    <span className={`on-tag on-tag-${side}`} style={{ ['--tag' as string]: color }}>
      <span className="on-tag-badge" aria-hidden>
        {[...seat.nickname.trim()][0]?.toUpperCase() ?? '?'}
        <span className={`on-tag-dot ${seat.connected ? 'on-tag-here' : ''}`} title={seat.connected ? 'Connected' : 'Not connected'} />
      </span>
      <span className="on-tag-name">{seat.nickname}</span>
      {chip && <span className={`on-tag-chip on-tag-chip-${chip.toLowerCase()}`}>{chip}</span>}
      {side === 'them' && <BotMark ownerId={seat.ownerId} />}
      <span className="sr-only">{side === 'me' ? ' (you)' : ''}{seat.connected ? '' : ', not connected'}{chip === 'AUTO' ? ', auto roll on' : ''}</span>
    </span>
  );
}

function ResultBanner({ view, m, onHome }: { view: RoomView; m: MatchState; onHome: () => void }) {
  const send = useOnline((s) => s.send);
  const fatal = useOnline((s) => s.fatal);
  const saved = useOnline((s) => s.saved);
  const me = view.you === 'host' ? view.host : view.guest!;
  const opponent = view.you === 'host' ? view.guest! : view.host;
  const won = m.result?.winnerId?.startsWith(`${me.ownerId}/`);
  const note =
    fatal || opponent.left ? `${opponent.nickname} has left.`
    : !opponent.connected ? `${opponent.nickname} is not connected.`
    : opponent.wantsRematch && !me.wantsRematch ? `${opponent.nickname} wants a rematch!`
    : me.wantsRematch ? `Waiting for ${opponent.nickname}…`
    : '';
  // The opponent has asked for a rematch and is waiting on you.
  const asked = opponent.wantsRematch && !me.wantsRematch && !opponent.left && opponent.connected && fatal === null;
  return (
    <section className="result-banner pad-sheet">
      {/* The result itself is already on the field and in the commentary, so the way home takes its place. */}
      <div className="on-result-side">
        <button className="btn play-leave-big on-home-btn" onClick={onHome}>← Online home</button>
        <div className="muted small">
          {m.result?.kind === 'tie' ? 'It was a tie.' : won ? 'You won!' : 'You lost.'} {note}{' '}
          {saved === 'yes' ? 'Saved to your online matches.' : saved === 'failed' ? 'Could not be saved in this browser.' : 'Saving…'}
        </div>
      </div>
      {/* The next thing to do once a match ends, so it glows, pulses and shines; it calls louder once the opponent has asked. */}
      <button
        className={`btn on-rematch ${asked ? 'on-rematch-asked' : ''}`}
        disabled={me.wantsRematch || opponent.left || !opponent.connected || fatal !== null}
        onClick={() => send({ t: 'rematch' })}
      >
        <span className="on-rematch-shine" aria-hidden />
        <span aria-hidden>🔁</span> {asked ? 'Accept Rematch' : 'Rematch'}
      </button>
    </section>
  );
}

/**
 * Who may bowl and who the game would pick. In 5-a-side only the two bowlers and the third batter bowl, within their
 * overs (modes.ts); everyone else is left off the list.
 */
function bowlerChoice(m: MatchState, view: RoomView, ownerId: string): { options: BowlerOption[]; suggested: string } {
  if (isQuickMode(view.mode) && view.lineup) {
    const options = modeBowlerOptions(m, view.mode, view.lineup, ownerId).filter((o) => o.reason !== 'Does not bowl');
    const first = options.find((o) => o.eligible)?.player.id ?? '';
    let suggested = first;
    try {
      suggested = suggestModeBowler(m, view.mode, view.lineup, ownerId);
    } catch {
      // Nobody can bowl: the server decides.
    }
    return { options, suggested };
  }
  return { options: bowlerOptions(m), suggested: suggestBowler(m, ownerId, view.lineup) };
}

function BowlerPicker({ m, options, suggested, disabled, timer, onPick }: {
  m: MatchState; options: BowlerOption[]; suggested: string; disabled: boolean; timer?: { ms: number; key: number }; onPick: (id: string) => void;
}) {
  const rows = bowlingCard(m, m.innings.length - 1);
  const inn = currentInnings(m);
  // Suggested first, then marked bowlers.
  const rank = (id: string, marked: boolean) => (id === suggested ? 0 : marked ? 1 : 2);
  const opts = [...options].sort((a, b) => rank(a.player.id, a.player.bowler) - rank(b.player.id, b.player.bowler));
  return (
    <PadSheet
      kicker={`Over ${Math.floor(inn.legalBalls / BALLS_PER_OVER) + 1}`}
      title="Choose your bowler"
      aside={<Countdown to={timer?.key ?? null} />}
      timer={timer}
    >
      <PickList
        label="Bowlers"
        rows={opts.map((o) => {
          const r = rows.find((x) => x.playerId === o.player.id);
          return {
            id: o.player.id,
            name: o.player.name,
            bowler: o.player.bowler,
            stat: r ? `${formatOvers(r.balls)}-${r.maidens}-${r.runs}-${r.wickets}` : '',
            note: o.reason ?? (o.player.id === suggested ? 'suggested' : undefined),
            suggested: o.player.id === suggested,
            disabled: disabled || !o.eligible,
            onPick: () => onPick(o.player.id),
          };
        })}
      />
    </PadSheet>
  );
}

function BatterPicker({ m, mode, out, disabled, timer, onPick }: {
  m: MatchState; mode: Mode; out?: string; disabled: boolean; timer?: { ms: number; key: number }; onPick: (id: string) => void;
}) {
  const first = currentInnings(m).nextIn;
  return (
    <PadSheet
      tone="wicket"
      kicker={out ? `${out} is out` : 'Wicket'}
      title="Who bats next?"
      aside={<Countdown to={timer?.key ?? null} />}
      timer={timer}
    >
      <PickList
        label="Batters"
        rows={modeBatterOptions(m, mode).map((p, i) => ({
          id: p.id,
          no: first + i,
          name: p.name,
          bowler: p.bowler,
          note: i === 0 ? 'next in' : undefined,
          suggested: i === 0,
          disabled,
          onPick: () => onPick(p.id),
        }))}
      />
    </PadSheet>
  );
}
