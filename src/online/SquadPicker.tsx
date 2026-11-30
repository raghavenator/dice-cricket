import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Team } from '../engine/types';
import type { Lineup } from './lineup';
import { STARTERS, defaultModeLineup, type QuickMode } from './modes';

/** How far a press must move before it is a drag rather than a tap. */
const DRAG_PX = 6;

interface Drag {
  id: string;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  moved: boolean;
}

/**
 * Picks the starters for a short mode from a squad: labelled slots (batters, then bowlers) beside the bench. Swap two
 * players by dragging one onto the other, or by tapping one and then the other; the keyboard does the same with Enter.
 * Every arrangement is legal, so each change goes straight up through `onChange`.
 */
export function SquadPicker({ team, mode, lineup, locked, onChange }: {
  team: Team;
  mode: QuickMode;
  lineup: Lineup;
  locked: boolean;
  onChange: (l: Lineup) => void;
}) {
  const { batters, bowlers } = STARTERS[mode];
  const starters = lineup.battingOrder;
  const bench = team.players.filter((p) => !starters.includes(p.id));
  const player = (id: string) => team.players.find((p) => p.id === id)!;
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  const slotLabel = (i: number) =>
    i < batters ? `Bat ${i + 1}` : bowlers === 1 ? 'Bowler' : `Bowler ${i - batters + 1}`;

  /** Swap two players: two starters change places; a bench player takes a starter's place. */
  const swap = (a: string, b: string) => {
    if (locked || a === b) return;
    const order = [...starters];
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia < 0 && ib < 0) return;
    if (ia >= 0 && ib >= 0) [order[ia], order[ib]] = [order[ib], order[ia]];
    else if (ia >= 0) order[ia] = b;
    else order[ib] = a;
    onChange({ battingOrder: order, bowlers: order.slice(batters) });
  };

  const tap = (id: string) => {
    if (locked) return;
    if (picked === null) setPicked(id);
    else {
      // Two bench players cannot swap: the second tap just picks that one instead.
      if (!starters.includes(picked) && !starters.includes(id)) setPicked(id === picked ? null : id);
      else {
        swap(picked, id);
        setPicked(null);
      }
    }
  };

  // ---------- Dragging a player onto another ----------
  const down = (e: PointerEvent<HTMLButtonElement>, id: string) => {
    if (locked || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const d = { id, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false };
    dragRef.current = d;
    setDrag(d);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    const next = { ...d, dx, dy, moved: d.moved || Math.hypot(dx, dy) > DRAG_PX };
    dragRef.current = next;
    setDrag(next);
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    if (!d.moved) {
      tap(d.id);
      return;
    }
    // The row under the finger, looking past the one being dragged (it sits on top, under the finger).
    const target = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => el.closest<HTMLElement>('[data-player]')?.dataset.player)
      .find((pid) => pid && pid !== d.id);
    if (target) swap(d.id, target);
    setPicked(null);
  };
  const cancel = () => {
    dragRef.current = null;
    setDrag(null);
  };

  const row = (id: string, label: string, onBench: boolean) => {
    const p = player(id);
    const lifted = drag?.id === id && drag.moved;
    const style: CSSProperties | undefined = lifted ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined;
    return (
      <li key={id} className="on-sheet-item">
        <button
          type="button"
          data-player={id}
          className={`on-sheet-row on-squad-row ${lifted ? 'on-sheet-lifted on-squad-lifted' : ''} ${picked === id ? 'on-squad-picked' : ''}`}
          style={style}
          disabled={locked}
          aria-pressed={picked === id}
          aria-label={`${label ? `${label}: ` : ''}${p.name}${p.bowler ? ', bowler' : ''}${picked && picked !== id ? '. Swap with the picked player' : ''}`}
          onPointerDown={(e) => down(e, id)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              tap(id);
            } else if (e.key === 'Escape') setPicked(null);
          }}
        >
          <span className={onBench ? 'on-squad-tag on-squad-tag-bench' : 'on-squad-tag'}>{label || 'Bench'}</span>
          <span className="on-sheet-name">{p.name}</span>
          {p.bowler && (
            <span className="on-squad-bowls" title="Bowler">
              <span className="on-ball" aria-hidden /> Bowls
            </span>
          )}
          <span className="on-drag" aria-hidden>⠿</span>
        </button>
      </li>
    );
  };

  return (
    <div className={`on-sheet on-squad ${drag?.moved ? 'on-sheet-dragging' : ''}`} style={{ '--team': team.color } as CSSProperties}>
      <div className="on-sheet-head">
        <h3 className="on-sheet-title">Your {starters.length}</h3>
        <button className="on-sheet-reset" disabled={locked} onClick={() => onChange(defaultModeLineup(team, mode))}>
          Reset
        </button>
      </div>
      <p className="on-sheet-hint">
        {mode === 'five'
          ? 'Top three bat first · the two bowlers bowl 2 overs each, Bat 3 bowls 1'
          : 'Three batters · the bowler bowls the over and does not bat'}
        {' '}· drag a player onto another, or tap two to swap
      </p>
      <div className="on-squad-cols">
        <section aria-label="Starting players">
          <div className="on-sheet-group">Starting</div>
          <ol className="on-sheet-list">{starters.map((id, i) => row(id, slotLabel(i), false))}</ol>
        </section>
        <section aria-label="Bench">
          <div className="on-sheet-group">Bench</div>
          <ol className="on-sheet-list">{bench.map((p) => row(p.id, '', true))}</ol>
        </section>
      </div>
    </div>
  );
}
