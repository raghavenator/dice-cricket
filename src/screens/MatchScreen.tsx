import { useCallback, useEffect, useRef, useState } from 'react';
import { Die } from '../components/Die';
import { BattingCard, BowlingCard, InningsTabs } from '../components/Scorecard';
import { rollDice } from '../engine/dice';
import {
  BALLS_PER_OVER, applyBall, bowlerOptions, chooseNextBatter, currentInnings, getTeam, needsBowler, nextBatterChoices,
  pickAutoBowler, setBowler, simulate, type SimUntil,
} from '../engine/match';
import { AutoDie } from '../components/AutoDie';
import { battingCard, bowlingCard, formatOvers } from '../engine/stats';
import { MatchCharts } from '../components/Charts';
import { Commentary } from '../components/Commentary';
import { ScorecardOrderToggle } from '../components/ScorecardOrder';
import { MatchStage, usePrefersReducedMotion } from '../components/MatchStage';
import { GameplayPager, useMedia, type PagerSection } from '../components/GameplayPager';
import { useDeliveryTimeline } from '../components/useDeliveryTimeline';
import { offlineFinal } from '../components/stageFinal';
import { firstInningsLine } from '../components/inningsBreak';
import { VersusScoreboard } from '../components/VersusScoreboard';
import { CommentaryFeed, GamePad, PadMore, PadSheet, PickList } from '../components/GamePad';
import { StageFinalOverlay } from '../components/StageFinalOverlay';
import { deliveryFor, waitingFor } from '../match3d/fromMatch';
import type { Kits } from '../match3d/kits';
import type { Speed } from '../match3d/timing';

type FlashKind = 'four' | 'six' | 'wicket';
import type { Ball, BowlerMode, MatchState, Rolls } from '../engine/types';
import { AUTO_DELAY_MAX, AUTO_DELAY_MIN, useGame, type RollSpeed } from '../store/useGameStore';

type Phase = 'idle' | 'roll1' | 'roll2';
type Scope = 'over' | 'innings' | 'match';

/** Where the match is, ball by ball: a batter picked after a wicket is remembered against the ball that fell. */
const ballKey = (m: MatchState) => `${m.innings.length - 1}:${currentInnings(m).balls.length}`;

function describe(m: MatchState, b: Ball): string {
  const inn = m.innings.find((i) => i.balls.includes(b)) ?? currentInnings(m);
  const bat = getTeam(m, inn.battingTeamId).players.find((p) => p.id === b.batterId)?.name;
  const fld = getTeam(m, inn.bowlingTeamId);
  const bowl = fld.players.find((p) => p.id === b.bowlerId)?.name;
  const pre = `${bowl} to ${bat}: `;
  if (b.roll1 !== 5) {
    const words: Record<number, string> = { 1: '1 run', 2: '2 runs', 3: '3 runs', 4: 'FOUR!', 6: 'SIX!' };
    return pre + words[b.runs];
  }
  if (!b.wicket) return `${pre}wicket check… ${b.roll2} — survives! Dot ball.`;
  const how =
    b.how === 'caught'
      ? `caught by ${fld.players.find((p) => p.id === b.fielderId)?.name}`
      : b.how === 'lbw' ? 'LBW' : 'BOWLED';
  return `${pre}wicket check… ${b.roll2} — OUT! ${how}`;
}

export function MatchScreen() {
  const live = useGame((s) => s.live);
  const updateLive = useGame((s) => s.updateLive);
  const closeLive = useGame((s) => s.closeLive);
  const go = useGame((s) => s.go);
  const prefs = useGame((s) => s.prefs);
  const setPrefs = useGame((s) => s.setPrefs);
  // Tables above graphs unless the player picked graphs first.
  const tablesFirst = prefs.scorecardOrder !== 'charts-first';

  const m = live?.match ?? null;
  const mRef = useRef(m);
  mRef.current = m;

  const [phase, setPhase] = useState<Phase>('idle');
  const [d1, setD1] = useState<{ v: number | null; id: number }>({ v: null, id: 0 });
  const [d2, setD2] = useState<{ v: number | null; id: number }>({ v: null, id: 0 });
  const [showCheck, setShowCheck] = useState(false);
  const [commentary, setCommentary] = useState<string[]>([]);
  const [auto, setAuto] = useState(false);
  const [scope, setScope] = useState<Scope>('innings');
  const anchor = useRef({ inn: 0, over: 0 });
  const [viewIdx, setViewIdx] = useState<number | null>(null);
  // One clock per ball for the dice, the 3D clip and the result.
  const reduced = usePrefersReducedMotion();
  const wide = useMedia('(min-width: 900px)');
  const tl = useDeliveryTimeline();
  const [diceMs, setDiceMs] = useState({ d1: 0, d2: 0 });
  const [stageKits, setStageKits] = useState<Kits | null>(null);
  // Once the last ball's clip has had its moment, put the result over the field.
  const ended = !!m?.result && phase === 'idle';
  const [showFinal, setShowFinal] = useState(false);
  // Between innings (before the second innings' first ball), say what the first innings made, after the same pause.
  const atBreak = !!m && m.innings.length === 2 && m.innings[1].balls.length === 0 && !m.result && phase === 'idle';
  const [showBreak, setShowBreak] = useState(false);
  // Auto batsman off: after a wicket the player picks who walks in, and play waits until they have.
  const [batterPickedAt, setBatterPickedAt] = useState<string | null>(null);
  const batterPending = (x: MatchState | null) =>
    !!x && x.settings.batterMode === 'manual' && nextBatterChoices(x).length > 1 && ballKey(x) !== batterPickedAt;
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

  const [flash, setFlash] = useState<{ id: number; kind: FlashKind; sub: string } | null>(null);

  const pushComment = (lines: string[]) => {
    const newestFirst = [...lines].reverse();
    setCommentary((c) => [...newestFirst, ...c].slice(0, 30));
  };

  const commit = useCallback(
    (rolls: Rolls) => {
      // The store's latest (a switch flipped during the clip is kept).
      const cur = useGame.getState().live?.match ?? mRef.current;
      if (!cur) return;
      const next = applyBall(cur, rolls);
      const prevInn = cur.innings.length - 1;
      const ball = next.innings[prevInn].balls[next.innings[prevInn].balls.length - 1];
      const lines = [describe(next, ball)];
      if (next.innings.length > cur.innings.length || next.innings[prevInn].done) {
        const done = next.innings[prevInn];
        lines.push(`End of innings — ${getTeam(next, done.battingTeamId).name} ${done.runs}/${done.wickets} (${formatOvers(done.legalBalls)} ov)`);
        const ni = next.innings[next.innings.length - 1];
        if (next.innings.length > cur.innings.length && ni.target !== null)
          lines.push(`${getTeam(next, ni.battingTeamId).name} need ${ni.target} to win`);
      }
      if (next.result) lines.push(`🏆 ${next.result.text}`);
      pushComment(lines);
      if (ball.wicket || ball.runs === 4 || ball.runs === 6) {
        const kind: FlashKind = ball.wicket ? 'wicket' : ball.runs === 6 ? 'six' : 'four';
        const row = battingCard(next, prevInn).find((r) => r.playerId === ball.batterId);
        const sub = row
          ? ball.wicket
            ? `${row.name} ${row.dismissal} · ${row.runs} (${row.balls})`
            : `${row.name} · ${row.runs}* (${row.balls})`
          : '';
        setFlash((f) => ({ id: (f?.id ?? 0) + 1, kind, sub }));
      }
      updateLive(next);
      setPhase('idle');
    },
    [updateLive],
  );

  const roll = useCallback(() => {
    const cur = mRef.current;
    if (!cur || cur.result || phase !== 'idle' || needsBowler(cur) || batterPending(cur)) return;
    const r = rollDice(Math.random);
    // The 3D clip shows this exact ball: preview it (applyBall is pure; commit applies it for real).
    // Auto-roll: fit the clip to the roll-to-roll period. Manual rolls use the Dice speed setting.
    const speed: Speed | { fitMs: number } = reduced
      ? 'reduced'
      : auto && prefs.rollSpeed !== 'instant' ? { fitMs: prefs.autoDelay } : prefs.rollSpeed;
    const d = deliveryFor(cur, applyBall(cur, r), speed)!;
    const t = d.timeline;
    setPhase('roll1');
    setShowCheck(false);
    // Die 1 lands as the ball is released; die 2 (wicket check) lands at the bat.
    setDiceMs({ d1: t.die1At, d2: t.die2At !== null ? t.die2At - t.die1At : 0 });
    setD1((x) => ({ v: r.roll1, id: x.id + 1 }));
    setStageKits(d.kits);
    tl.start({
      key: d.key,
      plan: d.plan,
      timeline: t,
      numbers: d.numbers,
      onCheck: r.roll1 === 5 ? () => {
        setPhase('roll2');
        setShowCheck(true);
        setD2((x) => ({ v: r.roll2!, id: x.id + 1 }));
      } : undefined,
      onResult: () => commit(r),
    });
  }, [phase, prefs.rollSpeed, prefs.autoDelay, auto, reduced, commit, tl.start, batterPickedAt]);

  const skipBall = useCallback(() => {
    setDiceMs({ d1: 0, d2: 0 });
    tl.skip();
  }, [tl.skip]);

  // Auto-roll loop
  useEffect(() => {
    if (!auto || !m || phase !== 'idle') return;
    if (m.result) {
      setAuto(false);
      return;
    }
    const innIdx = m.innings.length - 1;
    const over = Math.floor(currentInnings(m).legalBalls / BALLS_PER_OVER);
    if ((scope === 'over' && (innIdx !== anchor.current.inn || over !== anchor.current.over)) ||
        (scope === 'innings' && innIdx !== anchor.current.inn)) {
      setAuto(false);
      return;
    }
    if (needsBowler(m) || batterPending(m)) return; // waits for a manual pick
    // One ball every autoDelay, roll to roll (the clip is fitted to that period).
    const since = tl.delivery ? performance.now() - tl.delivery.startedAt : Infinity;
    const wait = Math.min(prefs.autoDelay, Math.max(0, prefs.autoDelay - since));
    const t = window.setTimeout(roll, wait);
    return () => clearTimeout(t);
  }, [auto, m, phase, scope, prefs.autoDelay, roll, tl.delivery, batterPickedAt]);

  const toggleAuto = useCallback(() => {
    const cur = mRef.current;
    if (!cur) return;
    setAuto((a) => {
      if (!a) {
        anchor.current = {
          inn: cur.innings.length - 1,
          over: Math.floor(currentInnings(cur).legalBalls / BALLS_PER_OVER),
        };
      }
      return !a;
    });
  }, []);

  // The fast-forward ladder: a tap on Over, Innings or Match plays on to the end of it; a tap on the one running pauses.
  const autoTo = (s: Scope) => {
    if (!m) return;
    if (auto && scope === s) {
      setAuto(false);
      return;
    }
    anchor.current = { inn: m.innings.length - 1, over: Math.floor(currentInnings(m).legalBalls / BALLS_PER_OVER) };
    setScope(s);
    setAuto(true);
  };

  // Simulating an innings or the match skips a lot at once, so it asks first (in the game, not a browser pop-up).
  const [askSim, setAskSim] = useState<'innings' | 'match' | null>(null);

  // Auto batsman and Auto bowler, switched on the match screen at any time. Each match keeps its own; a new match
  // starts with the player's last choice.
  // Both read the latest match from the store, so quick taps in a row each build on the last.
  const setMode = (what: 'batterMode' | 'bowlerMode', mode: BowlerMode) => {
    const cur = useGame.getState().live?.match;
    if (!cur) return;
    let next: MatchState = { ...cur, settings: { ...cur.settings, [what]: mode } };
    // Back on Auto while a bowler is wanted: Auto picks now, so play carries on.
    if (what === 'bowlerMode' && mode === 'auto' && needsBowler(next)) next = setBowler(next, pickAutoBowler(next));
    updateLive(next);
    setPrefs({ lastSettings: { ...useGame.getState().prefs.lastSettings, [what]: mode } });
  };
  const pickBatter = (playerId: string) => {
    const cur = useGame.getState().live?.match;
    if (!cur) return;
    if (nextBatterChoices(cur)[0]?.id !== playerId) updateLive(chooseNextBatter(cur, playerId));
    setBatterPickedAt(ballKey(cur));
  };

  // While Auto plays on (Over, Innings or Match), a pick it is waiting for does not hold it up for ever: after a wicket
  // the player has 10s to pick who walks in, and at the end of an over 15s to pick the bowler; then Auto picks.
  const autoWait: 'batter' | 'bowler' | null =
    m && auto && phase === 'idle' && !m.result ? (batterPending(m) ? 'batter' : needsBowler(m) ? 'bowler' : null) : null;
  const autoWaitKey = autoWait && m ? `${autoWait}:${ballKey(m)}` : null;
  const [autoPickAt, setAutoPickAt] = useState<{ key: string; at: number; ms: number } | null>(null);
  useEffect(() => {
    if (!autoWaitKey) return;
    const ms = autoWait === 'batter' ? 10_000 : 15_000;
    setAutoPickAt({ key: autoWaitKey, at: Date.now() + ms, ms });
    const t = window.setTimeout(() => {
      const cur = useGame.getState().live?.match;
      if (!cur || cur.result) return;
      if (autoWait === 'batter') {
        const next = nextBatterChoices(cur)[0];
        if (next) pickBatter(next.id);
      } else if (needsBowler(cur)) updateLive(setBowler(cur, pickAutoBowler(cur)));
    }, ms);
    return () => clearTimeout(t);
    // One timer per wait (keyed by what is waited for and where).
  }, [autoWaitKey]);
  const autoPick = autoWaitKey && autoPickAt?.key === autoWaitKey ? autoPickAt : null;

  // Keyboard: Space = roll, A = auto
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      if (e.code === 'Space') {
        e.preventDefault();
        roll();
      } else if (e.key === 'a' || e.key === 'A') toggleAuto();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roll, toggleAuto]);

  if (!m || !live) {
    return (
      <div className="screen">
        <p>No match in progress.</p>
        <button className="btn" onClick={() => go({ name: 'home' })}>Home</button>
      </div>
    );
  }

  const curIdx = m.innings.length - 1;
  const shownIdx = viewIdx ?? curIdx;
  const busy = phase !== 'idle';
  const pickNeeded = needsBowler(m);

  const sim = (until: SimUntil) => {
    if (busy) return;
    tl.cancel();
    const before = m;
    const next = simulate(m, Math.random, until);
    const lines: string[] = [];
    for (let i = before.innings.length - 1; i < next.innings.length; i++) {
      const x = next.innings[i];
      if (x.done) lines.push(`End of innings — ${getTeam(next, x.battingTeamId).name} ${x.runs}/${x.wickets} (${formatOvers(x.legalBalls)} ov)`);
    }
    lines.unshift(`Simulated ${until === 'over' ? 'to end of over' : until === 'innings' ? 'to end of innings' : 'rest of match'}`);
    if (next.result) lines.push(`🏆 ${next.result.text}`);
    pushComment(lines);
    setAuto(false);
    updateLive(next);
  };

  const waiting = waitingFor(m);
  const final = showFinal ? offlineFinal(m) : null;

  const leave = () => go(live.tournamentId ? { name: 'tourHub', id: live.tournamentId } : { name: 'home' });
  const rollLabel = busy ? 'Rolling…' : pickNeeded ? 'Choose a bowler' : '🎲 Roll';

  // Scoreboard (the big FOUR!/SIX!/OUT! label shows on the 3D stage)
  const scoreboard = <VersusScoreboard m={m} flash={flash} />;

  const dice = (
    <div className="play-dice" title="1·2·3·4·6 = runs | 5 = wicket check (4+ out, 3 or less dot)">
      <Die value={d1.v} rollId={d1.id} duration={diceMs.d1} size={wide ? 87 : 63} />
      <span className={`die-slot ${showCheck ? '' : 'die-slot-off'}`} title="Wicket check">
        <Die value={d2.v} rollId={d2.id} duration={diceMs.d2} size={wide ? 69 : 51} tone="check" dim={!showCheck} />
      </span>
    </div>
  );

  const rollButton = (
    <button className="pad-roll" onClick={roll} disabled={busy || pickNeeded} title="Roll (Space)">
      <span className={`pad-roll-label ${busy ? 'pad-roll-long' : ''}`}>{busy ? 'Rolling' : 'Roll'}</span>
    </button>
  );

  // Settings and less-used controls, in the ⋯ menu.
  const more = (
    <>
      <label className="menu-row">
        <span className="menu-key">Auto speed</span>
        <span className="menu-speed">
          <input
            type="range" min={AUTO_DELAY_MIN} max={AUTO_DELAY_MAX} step={100} value={prefs.autoDelay}
            aria-label="Seconds between auto rolls"
            onChange={(e) => setPrefs({ autoDelay: Number(e.target.value) })}
          />
          <b>{(prefs.autoDelay / 1000).toFixed(1)}s</b>
        </span>
      </label>
      <div className="menu-row">
        <span className="menu-key">Dice</span>
        <span className="menu-seg" role="group" aria-label="Dice speed">
          {(['normal', 'fast', 'instant'] as RollSpeed[]).map((s) => (
            <button key={s} className={prefs.rollSpeed === s ? 'on' : ''} aria-pressed={prefs.rollSpeed === s} onClick={() => setPrefs({ rollSpeed: s })}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </span>
      </div>
      <div className="menu-row">
        <span className="menu-key">Simulate</span>
        <span className="menu-sim">
          <button disabled={busy} data-close onClick={() => sim('over')}>Over</button>
          <button disabled={busy} data-close onClick={() => setAskSim('innings')}>Innings</button>
          <button disabled={busy} data-close onClick={() => setAskSim('match')}>Match</button>
        </span>
      </div>
    </>
  );

  // Over, Innings, Match: one tap picks how far Auto plays and starts it; the running one shows Pause.
  const ladder = (
    <div className="ff-ladder" role="group" aria-label="Auto until end of">
      {(['over', 'innings', 'match'] as Scope[]).map((s, i) => {
        const on = auto && scope === s;
        const name = s[0].toUpperCase() + s.slice(1);
        return (
          <button
            key={s}
            className={`ff-step ${on ? 'ff-on' : ''}`}
            aria-pressed={on}
            title={on ? `Auto is playing to the end of the ${s}: tap to pause (A)` : `Auto to the end of the ${s}`}
            onClick={() => autoTo(s)}
          >
            {on ? (
              <>
                <span className="ff-name">Pause</span>
                <span className="ff-pause" aria-hidden><i /><i /></span>
              </>
            ) : (
              <>
                <span className="ff-name">{name}</span>
                <span className="ff-arrows" aria-hidden>{'▶︎'.repeat(i + 1)}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );

  const stageSection = (
    <div className="play">
      <MatchStage
        className="play-stage"
        delivery={tl.delivery}
        kits={(tl.delivery && stageKits) || waiting.kits}
        idleNumbers={waiting.numbers}
        onSkip={skipBall}
      >
        {showBreak && !final && (
          // Offline you play both sides, so it is always the team's name.
          <div className="stage-final stage-final-break" role="status">
            <span className="stage-final-title stage-final-long">{firstInningsLine(getTeam(m, m.innings[0].battingTeamId).name, m.innings[0].runs)}</span>
            {m.innings[1].target !== null && <span className="stage-final-margin">Target {m.innings[1].target}</span>}
          </div>
        )}
        {final && <StageFinalOverlay final={final} long />}
      </MatchStage>
      <div className="play-top">
        <div className="play-top-main">
          {scoreboard}
          <button className="btn play-home play-leave-big" onClick={leave} title="The match is saved; resume any time">← Leave</button>
        </div>
      </div>
      <GamePad
        dice={dice}
        sheet={
          m.result ? (
            <PadSheet
              kicker="Result"
              title={m.result.text}
              aside={<button className="btn btn-primary" onClick={closeLive}>{live.tournamentId ? 'Back to tournament' : live.seriesId ? 'Back to series' : 'Finish'}</button>}
            >
              <p className="pad-sheet-note">{live.saved ? 'Saved to stats.' : 'Saving…'} Swipe down for the full scorecard.</p>
            </PadSheet>
          ) : askSim ? (
            <PadSheet kicker="Simulate" title={askSim === 'innings' ? 'Simulate to the end of the innings?' : 'Simulate the rest of the match?'}>
              <p className="pad-sheet-note">Every ball is played at once, with no clips. This can't be undone.</p>
              <div className="pad-sheet-actions">
                <button className="btn" onClick={() => setAskSim(null)} autoFocus>Keep playing</button>
                <button className="btn btn-primary" disabled={busy} onClick={() => { setAskSim(null); sim(askSim); }}>Simulate</button>
              </div>
            </PadSheet>
          ) : batterPending(m) && !busy ? (
            <BatterPicker m={m} onPick={pickBatter} autoPick={autoPick} />
          ) : pickNeeded && !busy ? (
            <BowlerPicker m={m} onPick={(id) => updateLive(setBowler(m, id))} autoPick={autoPick} />
          ) : null
        }
        feed={<CommentaryFeed lines={commentary} max={wide ? 3 : 2} empty={`${m.tossText}. Press Roll (or Space) to bowl.`} />}
        actions={
          !m.result && (
            <>
              {/* Bat, Bowl and ⋯ in one group: an even row of tiles on narrower screens, ⋯ first on wide ones. */}
              <div className="auto-dice" role="group" aria-label="Auto batsman, bowler and more">
                <AutoDie
                  icon="bat" label="Bat" name="Auto batsman" on={m.settings.batterMode !== 'manual'}
                  help="the next in the batting order walks in after a wicket; off, you pick"
                  onToggle={() => setMode('batterMode', useGame.getState().live?.match.settings.batterMode === 'manual' ? 'auto' : 'manual')}
                />
                <AutoDie
                  icon="bowl" label="Bowl" name="Auto bowler" on={m.settings.bowlerMode === 'auto'}
                  help="a bowler is chosen for each over; off, you pick"
                  onToggle={() => setMode('bowlerMode', useGame.getState().live?.match.settings.bowlerMode === 'auto' ? 'manual' : 'auto')}
                />
                <PadMore label="Speed and simulate">{more}</PadMore>
              </div>
              {ladder}
              {rollButton}
            </>
          )
        }
      />
    </div>
  );

  const tabs = (
    <div className="pager-head">
      <InningsTabs m={m} value={shownIdx} onChange={(i) => setViewIdx(i === curIdx ? null : i)} />
      <ScorecardOrderToggle value={tablesFirst ? 'tables-first' : 'charts-first'} onChange={(v) => setPrefs({ scorecardOrder: v })} />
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
      sections={[{ id: 'play', label: 'Match', content: stageSection }, ...(tablesFirst ? [tables, graphs] : [graphs, tables])]}
      fab={!m.result && <button className="btn btn-primary btn-roll pager-roll" onClick={roll} disabled={busy || pickNeeded} title="Space">{rollLabel}</button>}
    />
  );
}

/** After a wicket, with Auto batsman off: who walks in next (the next in the order first, marked). */
type AutoPick = { at: number; ms: number } | null;

/** "Auto in 8s", counting down to when Auto makes the pick itself. */
function AutoIn({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  return <span className="pad-auto-in">Auto in {Math.max(0, Math.ceil((at - now) / 1000))}s</span>;
}

/** The bar along a pick panel's top edge, draining until Auto picks (keyed by its deadline). */
const autoTimer = (a: AutoPick) => (a ? { ms: a.at - Date.now(), key: a.at } : undefined);

function BatterPicker({ m, onPick, autoPick }: { m: MatchState; onPick: (id: string) => void; autoPick: AutoPick }) {
  const inn = currentInnings(m);
  const last = inn.balls[inn.balls.length - 1];
  const team = getTeam(m, inn.battingTeamId);
  const outName = team.players.find((p) => p.id === last?.batterId)?.name;
  const choices = nextBatterChoices(m);
  return (
    <PadSheet
      tone="wicket"
      kicker={`${outName ? `${outName} is out` : 'Wicket'} · ${team.name}`}
      title="Who bats next?"
      timer={autoTimer(autoPick)}
      aside={<>{autoPick && <AutoIn at={autoPick.at} />}<button className="pad-link" onClick={() => onPick(choices[0].id)}>Next in order</button></>}
    >
      <PickList
        label="Batters"
        rows={choices.map((p, i) => ({
          id: p.id,
          no: inn.nextIn + i,
          name: p.name,
          bowler: p.bowler,
          note: i === 0 ? 'next in' : undefined,
          suggested: i === 0,
          onPick: () => onPick(p.id),
        }))}
      />
    </PadSheet>
  );
}

function BowlerPicker({ m, onPick, autoPick }: { m: MatchState; onPick: (id: string) => void; autoPick: AutoPick }) {
  const rows = bowlingCard(m, m.innings.length - 1);
  const overNo = Math.floor(currentInnings(m).legalBalls / BALLS_PER_OVER) + 1;
  return (
    <PadSheet
      kicker={`Over ${overNo} · ${getTeam(m, currentInnings(m).bowlingTeamId).name}`}
      title="Choose a bowler"
      timer={autoTimer(autoPick)}
      aside={<>{autoPick && <AutoIn at={autoPick.at} />}<button className="pad-link" onClick={() => onPick(pickAutoBowler(m))}>Pick for me</button></>}
    >
      <PickList
        label="Bowlers"
        rows={bowlerOptions(m).map((o) => {
          const r = rows.find((x) => x.playerId === o.player.id);
          return {
            id: o.player.id,
            name: o.player.name,
            bowler: o.player.bowler,
            stat: r ? `${formatOvers(r.balls)}-${r.maidens}-${r.runs}-${r.wickets}` : '',
            note: o.reason,
            disabled: !o.eligible,
            onPick: () => onPick(o.player.id),
          };
        })}
      />
    </PadSheet>
  );
}
