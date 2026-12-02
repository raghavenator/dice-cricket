import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Die } from '../components/Die';
import { PRESET_TEAMS } from '../data/presets';
import { AutoToggles } from './AutoToggles';
import { BotMark } from './BotMark';
import { LineupEditor } from './LineupEditor';
import { OnlineMatch } from './OnlineMatch';
import { getGuest } from './guest';
import type { Lineup } from './lineup';
import { isQuickMode, modeName, squadKey } from './modes';
import { goHome, goQuick, goRoom, inviteLink } from './nav';
import { recallLineup, rememberLineup } from './onlineDb';
import type { ClientMessage, RoomView, SeatView } from './protocol';
import { problemFor } from './room';
import { preferredQuickTeam } from './quickTeam';
import { TeamCrest } from './TeamCrest';
import { loadTeams, type TeamChoice } from './teams';
import { Countdown } from './time';
import { quickMatch, useOnline } from './useOnlineStore';
import { MAX_OVERS, MIN_OVERS } from './validate';

const OVERS = [1, 2, 5, 10, 20];
/** How often someone waiting for a quick match asks whether there is anyone to join instead. */
const LOOK_AGAIN_MS = 8000;
const SAMPLE_TEAMS: TeamChoice[] = PRESET_TEAMS.map((team) => ({ team, problem: null }));

/** Connects to a room for as long as it is on screen, and shows whatever stage it is at. */
export function OnlineRoom({ code }: { code: string }) {
  const status = useOnline((s) => s.status);
  const view = useOnline((s) => s.view);
  const match = useOnline((s) => s.match);
  const fatal = useOnline((s) => s.fatal);
  const join = useOnline((s) => s.join);
  const quit = useOnline((s) => s.quit);

  useEffect(() => {
    join(code);
    return quit;
  }, [code, join, quit]);

  // A finished match stays on screen even if the room has since closed.
  const showMatch = view && match && (view.phase === 'playing' || view.phase === 'finished');

  let body: React.ReactNode;
  if (fatal && !showMatch)
    body = (
      <div className="screen on-narrow">
        <h2>{view?.access === 'quick' && fatal === 'This room has closed' ? 'Your opponent left' : fatal}</h2>
        {fatal === 'Room not found' && (
          <p className="muted">Check the code with your friend. Rooms close after 30 minutes if nobody joins.</p>
        )}
        <div className="btn-row">
          {view?.access === 'quick' && (
            <button className="btn btn-primary" onClick={() => goQuick(view.mode === 'super' ? 'super' : 'five')}>Find another match</button>
          )}
          <button className="btn" onClick={goHome}>Online home</button>
        </div>
      </div>
    );
  else if (!view)
    body = (
      <div className="screen on-narrow">
        <p className="muted">Connecting to room {code}…</p>
        <button className="btn btn-ghost" onClick={goHome}>Cancel</button>
      </div>
    );
  else if (showMatch) body = <OnlineMatch />;
  else if (view.phase === 'toss') body = <Toss view={view} />;
  else if (view.access === 'quick') body = <QuickSearching view={view} />;
  else body = <Setup view={view} />;

  return (
    <>
      {status === 'lost' && !fatal && <div className="on-banner" role="status">Connection lost. Reconnecting…</div>}
      {body}
      <Toast />
    </>
  );
}

function Toast() {
  const toast = useOnline((s) => s.toast);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast.text);
    const t = window.setTimeout(() => setShown(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  return shown ? <div className="on-toast" role="alert">{shown}</div> : null;
}

export function Presence({ seat }: { seat: SeatView }) {
  return (
    <span className={`on-dot ${seat.connected ? 'on-here' : ''}`} title={seat.connected ? 'Connected' : 'Not connected'} />
  );
}

// ---------- Before the match ----------

/**
 * Sets the team, then last time's lineup for it if it still fits: in a short mode, the starters picked for that mode;
 * otherwise the batting order and bowlers, if they fit these overs.
 */
async function chooseTeam(send: (m: ClientMessage) => void, team: TeamChoice['team'], room: Pick<RoomView, 'mode' | 'overs'>) {
  const saved = await recallLineup(isQuickMode(room.mode) ? squadKey(team.id, room.mode) : team.id);
  send({ t: 'setTeam', team });
  if (!saved) return;
  // Bowlers are chosen during the match, so a bowling plan saved before is left out.
  const { bowlingPlan: _, ...noPlan } = saved;
  if (problemFor(room, team, noPlan) === null) send({ t: 'setLineup', lineup: noPlan });
}

/** Two people can each end up waiting in a quick-match room of their own. Asking again brings the later one to the earlier one. */
function useLookAgain(view: RoomView) {
  const looking = view.access === 'quick' && view.phase === 'waiting';
  useEffect(() => {
    if (!looking) return;
    const look = async () => {
      const code = isQuickMode(view.mode) ? await quickMatch(getGuest().nickname, view.mode, view.code).catch(() => view.code) : view.code;
      const now = useOnline.getState().view;
      if (code === view.code || now?.code !== view.code || now.phase !== 'waiting') return;
      await useOnline.getState().leave();
      goRoom(code);
    };
    const t = window.setInterval(() => void look(), LOOK_AGAIN_MS);
    return () => clearInterval(t);
  }, [looking, view.code, view.mode]);
}

const SEARCH_ROLL_MS = 850;
/** Tilted like the home screen's die, so its top and side show. */
const SEARCH_TILT: [number, number] = [-24, -32];

/** The busy indicator while searching: the home screen's die, tumbling to a new number with a hop, over and over. */
function SearchDie() {
  const [roll, setRoll] = useState({ value: 6, id: 0 });
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const next = () => setRoll((r) => ({ value: 1 + ((r.value + Math.floor(Math.random() * 5)) % 6), id: r.id + 1 }));
    const first = window.setTimeout(next, 150);
    const every = window.setInterval(next, SEARCH_ROLL_MS + 150);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  return (
    <div className={`title-dice on-search-die ${roll.id ? `title-dice-hop-${roll.id % 2}` : ''}`} aria-hidden>
      <Die value={roll.value} rollId={roll.id} duration={SEARCH_ROLL_MS} size={46} tilt={SEARCH_TILT} />
    </div>
  );
}

function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * A quick-match room before the toss. The team chosen on the previous page is set, and Ready is sent
 * as soon as someone joins, so all the player sees is the search. The opponent is not shown here.
 */
function QuickSearching({ view }: { view: RoomView }) {
  const send = useOnline((s) => s.send);
  const me = view.you === 'host' ? view.host : view.guest!;
  const found = view.phase === 'setup';
  const [wanted] = useState(() => preferredQuickTeam());
  const [choosing, setChoosing] = useState(false);
  const [since] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const chose = useRef(false);
  const pending = useRef(false);
  const team = view.team ?? wanted;

  useLookAgain(view);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Set the chosen team once. Messages go in order, so Ready (below) always arrives after the lineup.
  useEffect(() => {
    if (view.team || chose.current) return;
    chose.current = true;
    setChoosing(true);
    void chooseTeam(send, wanted, view).finally(() => setChoosing(false));
  }, [view.team, view.mode, view.overs, send, wanted]);

  // Ready as soon as there is an opponent. Sent again only if the server later clears it.
  useEffect(() => {
    if (me.ready || !found) {
      pending.current = false;
      return;
    }
    if (choosing || !view.team || !view.lineup || pending.current) return;
    pending.current = true;
    send({ t: 'ready' });
  }, [found, choosing, me.ready, view.team, view.lineup, send]);

  const cancel = () => void useOnline.getState().leave().then(() => goQuick(isQuickMode(view.mode) ? view.mode : 'five'));

  return (
    <div className="screen on-title">
      <header className="title-head">
        <h1 className="title-logo on-title-logo">{found ? 'Opponent Found' : 'Finding Opponent'}</h1>
        <div className={`on-mode-badge ${view.mode === 'super' ? 'on-mode-super' : ''}`}>
          <span>{isQuickMode(view.mode) ? modeName(view.mode) : `${view.overs} overs`}</span>
        </div>
      </header>
      <div className={`on-crest-big ${found ? '' : 'on-searching'}`}>
        <TeamCrest team={team} size={150} />
      </div>
      <div className="on-team-name">{team.name}</div>
      {found ? (
        <p className="on-hint" role="status">Starting…</p>
      ) : (
        <div className="on-search" role="status" aria-label={`Searching, ${elapsed(now - since)}`}>
          <SearchDie />
          <span className="on-search-word" aria-hidden>Searching<span className="on-search-dots" /></span>
          <span className="on-search-time" aria-hidden>{elapsed(now - since)}</span>
        </div>
      )}
      <nav className="title-menu home-menu dice-menu" aria-label="Quick match">
        {!found && <button className="title-item" onClick={cancel}>Cancel</button>}
      </nav>
    </div>
  );
}

/** Copies text, saying "Copied" on the button for a moment. */
function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt('Copy this:', text);
    }
  };
  return { copied, copy };
}

/** The room code, one letter on each die, with the ways to share it. */
function Invite({ code, children }: { code: string; children?: ReactNode }) {
  const { copied, copy } = useCopy();
  return (
    <div className="card on-pad on-invite-hero">
      <span className="on-label">Room code</span>
      <div className="on-code-dice" aria-label={`Room code ${code.split('').join(' ')}`}>
        {code.split('').map((c, i) => (
          <span key={i} className="on-code-die" aria-hidden>{c}</span>
        ))}
      </div>
      <div className="on-invite-btns">
        <button className="btn" onClick={() => void copy(code, 'code')}>{copied === 'code' ? 'Copied ✓' : 'Copy code'}</button>
        <button className="btn btn-primary" onClick={() => void copy(inviteLink(code), 'link')}>{copied === 'link' ? 'Copied ✓' : 'Copy link'}</button>
      </div>
      {children}
    </div>
  );
}

/** A player in the room, as a small badge: who, which team, and whether they are ready. */
function SeatBadge({ seat, label }: { seat: SeatView | null; label: string }) {
  if (!seat)
    return (
      <span className="on-badge on-badge-empty">
        <span className="on-badge-dot" /> Empty seat
      </span>
    );
  return (
    <span className="on-badge">
      <Presence seat={seat} /> <b>{seat.nickname}</b>
      {label && <span className="muted small">{label}</span>}
      {seat.team && <span className="on-badge-team" style={{ background: seat.team.color }}>{seat.team.short}</span>}
      <span className={seat.ready ? 'on-ready small' : 'muted small'}>
        {!seat.connected ? 'Away' : seat.ready ? '✓ Ready' : 'Not ready'}
      </span>
    </span>
  );
}

function Seats({ me, opponent, isHost }: { me: SeatView; opponent: SeatView | null; isHost: boolean }) {
  return (
    <div className="on-seats">
      <SeatBadge seat={me} label={isHost ? 'you · host' : 'you'} />
      <SeatBadge seat={opponent} label={isHost ? '' : 'host'} />
    </div>
  );
}

function Setup({ view }: { view: RoomView }) {
  const send = useOnline((s) => s.send);
  const [teams, setTeams] = useState<TeamChoice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isHost = view.you === 'host';
  const me = isHost ? view.host : view.guest!;
  const opponent = isHost ? view.guest : view.host;
  const quick = view.access === 'quick';
  const strangers = view.access !== 'private';

  useEffect(() => {
    let here = true;
    if (strangers) setTeams(SAMPLE_TEAMS);
    else void loadTeams().then((t) => here && setTeams(t));
    return () => {
      here = false;
    };
  }, [strangers]);

  useLookAgain(view);

  const pickTeam = async ({ team }: TeamChoice) => {
    if (me.ready || team.id === view.team?.id) return;
    await chooseTeam(send, team, view);
  };

  const changeLineup = useCallback(
    (lineup: Lineup) => {
      send({ t: 'setLineup', lineup });
      if (view.team) void rememberLineup(view.team.id, lineup);
    },
    [send, view.team],
  );

  const leave = () => void useOnline.getState().leave().then(goHome);

  const waitingOn = !opponent
    ? quick ? 'Looking for an opponent. You can choose your team now.' : 'Waiting for your opponent to join. You can choose your team now.'
    : !view.team
      ? 'Choose your team.'
      : problem ?? (me.ready ? `Waiting for ${opponent.nickname} to get ready…` : opponent.ready ? `${opponent.nickname} is ready. Press Ready to start.` : 'Set your lineup, then press Ready.');

  return (
    <div className="screen">
      <div className="title-row">
        <h2>{opponent ? 'Match setup' : quick ? 'Looking for an opponent…' : strangers ? 'Open room' : 'Invite a friend'}</h2>
        <div className="btn-row">
          {isHost && opponent && !quick && (
            <button
              className="btn btn-ghost danger"
              onClick={() => confirm(`Remove ${opponent.nickname} from the room? They won't be able to come back.`) && send({ t: 'removeGuest' })}
            >
              Remove {opponent.nickname}
            </button>
          )}
          <button className="btn btn-ghost" onClick={leave}>Leave room</button>
        </div>
      </div>

      {!opponent && !quick ? (
        <Invite code={view.code}>
          {isHost && (
            <div className="on-invite-open">
              <span className="muted small">
                {strangers
                  ? 'Anyone can join from the list of open rooms. You both play with a sample team.'
                  : 'Only people with the code or link can join.'}
              </span>
              <button className="btn btn-ghost small" onClick={() => send({ t: 'setOpen', on: !strangers })}>
                {strangers ? 'Make it private' : 'Open it to anyone'}
              </button>
            </div>
          )}
          <Seats me={me} opponent={opponent} isHost={isHost} />
        </Invite>
      ) : (
        <>
          {!opponent && quick && (
            <div className="card on-pad">
              <p className="muted on-flat">5 overs, sample teams. The match starts 60 seconds after someone joins, or as soon as you are both ready.</p>
            </div>
          )}
          <div className="card on-pad"><Seats me={me} opponent={opponent} isHost={isHost} /></div>
        </>
      )}

      <div className="on-setup-grid">
        <div className="card on-pad on-team-pick">
          <span className="on-label">Your team{view.team ? ` · ${view.team.name}` : ''}</span>
          <div className="on-crest-row" role="radiogroup" aria-label="Your team">
            {(teams ?? []).map((c) => {
              const on = c.team.id === view.team?.id;
              return (
                <button
                  key={c.team.id}
                  role="radio"
                  aria-checked={on}
                  aria-label={c.team.name}
                  title={c.problem ? `${c.problem}. Edit it in Teams to use it online.` : c.team.name}
                  className={`on-crest-pick ${on ? 'on-crest-on' : ''}`}
                  disabled={me.ready || c.problem !== null}
                  onClick={() => void pickTeam(c)}
                >
                  <TeamCrest team={c.team} size={44} />
                  <span className="on-crest-name">{c.team.name.split(' ').slice(-1)[0]}</span>
                </button>
              );
            })}
          </div>
          {(teams ?? []).filter((c) => c.problem).map((c) => (
            <p key={c.team.id} className="muted small on-flat">{c.team.name}: {c.problem}. Edit it in Teams to use it online.</p>
          ))}
        </div>

        <div className="card on-pad on-overs-pick">
          <span className="on-label">Overs per side</span>
          {isHost && !quick ? (
            <div className="seg">
              {OVERS.map((n) => (
                <button key={n} className={`seg-btn ${n === view.overs ? 'seg-on' : ''}`} onClick={() => send({ t: 'setSettings', overs: n })}>
                  {n}
                </button>
              ))}
              <label className="inline small">
                <span className="muted">Other:</span>
                <input
                  type="number"
                  min={MIN_OVERS}
                  max={MAX_OVERS}
                  value={view.overs}
                  onChange={(e) => {
                    const n = Math.floor(Number(e.target.value));
                    if (n >= MIN_OVERS && n <= MAX_OVERS) send({ t: 'setSettings', overs: n });
                  }}
                />
              </label>
            </div>
          ) : (
            <div><b>{view.overs}</b> <span className="muted small">{quick ? '(quick match)' : '(the host decides)'}</span></div>
          )}
        </div>
      </div>

      {view.team && view.lineup && (
        <LineupEditor
          key={`${view.team.id}-${view.overs}`}
          team={view.team}
          lineup={view.lineup}
          overs={view.overs}
          locked={me.ready}
          onChange={changeLineup}
          onProblem={setProblem}
        />
      )}

      {view.team && (
        <div className="card on-pad">
          <h3>During the match</h3>
          <AutoToggles auto={me.auto} show={['batter', 'bowler']} explain />
          <p className="hint">If off, you get 5 seconds to pick each time. You can switch these during the match too.</p>
        </div>
      )}

      <div className="on-ready-bar">
        <span className={problem && view.team ? 'on-error' : 'muted'}>
          {waitingOn}
          {view.clock.deadline !== null && <> Starts in <Countdown to={view.clock.deadline} />.</>}
        </span>
        {me.ready ? (
          <button className="btn" onClick={() => send({ t: 'unready' })}>Edit</button>
        ) : (
          <button className="btn btn-primary" disabled={!opponent || !view.team || problem !== null} onClick={() => send({ t: 'ready' })}>
            Ready
          </button>
        )}
      </div>
    </div>
  );
}

// ---------- Toss ----------

function Toss({ view }: { view: RoomView }) {
  const send = useOnline((s) => s.send);
  const { toss, clock } = view;
  const opponent = view.you === 'host' ? view.guest! : view.host;
  const mine = clock.turn?.seat === view.you;
  const caller = view.you === 'guest' ? 'You' : opponent.nickname;

  return (
    <div className="screen on-narrow on-toss">
      <h2>Toss</h2>
      <div className="on-coin" aria-hidden>🪙</div>
      {!toss?.winner ? (
        mine ? (
          <>
            <p>Call it.</p>
            <div className="btn-row on-center">
              <button className="btn btn-primary" onClick={() => send({ t: 'callToss', call: 'heads' })}>Heads</button>
              <button className="btn btn-primary" onClick={() => send({ t: 'callToss', call: 'tails' })}>Tails</button>
            </div>
          </>
        ) : (
          <p>{opponent.nickname}<BotMark ownerId={opponent.ownerId} /> is calling…</p>
        )
      ) : (
        <>
          <p>{caller} called {toss.call}. It's <b>{toss.face}</b>.</p>
          {mine ? (
            <>
              <p><b>You won the toss.</b></p>
              <div className="btn-row on-center">
                <button className="btn btn-primary" onClick={() => send({ t: 'chooseInnings', choice: 'bat' })}>Bat first</button>
                <button className="btn btn-primary" onClick={() => send({ t: 'chooseInnings', choice: 'bowl' })}>Bowl first</button>
              </div>
            </>
          ) : (
            <p>{opponent.nickname}<BotMark ownerId={opponent.ownerId} /> won the toss and is deciding…</p>
          )}
        </>
      )}
      <p className="muted">
        {clock.paused ? `Waiting for ${opponent.nickname} to reconnect…` : <Countdown to={clock.deadline} />}
      </p>
      <button className="btn btn-ghost" onClick={() => void useOnline.getState().leave().then(goHome)}>Leave room</button>
    </div>
  );
}
