import { StageBurst } from './MatchStage';
import type { StageFinal } from './stageFinal';

const CONFETTI_COLOURS = ['#ffd23a', '#ff5c5c', '#58a6ff', '#b98cff', '#3ddc6b', '#ffffff'];
const CANNON = 24; // pieces from each bottom corner
/** Firework bursts: where (as % of the view) and when. */
const FIREWORKS: { x: number; y: number; delay: number; colour: string }[] = [
  { x: 20, y: 26, delay: 0.35, colour: '#ffd23a' },
  { x: 80, y: 22, delay: 0.65, colour: '#58a6ff' },
  { x: 32, y: 70, delay: 0.95, colour: '#ff5c5c' },
  { x: 70, y: 66, delay: 1.25, colour: '#b98cff' },
  { x: 50, y: 16, delay: 1.6, colour: '#3ddc6b' },
];
const SPARKS = 12;
const TWINKLES = 8;

/** Letters that animate one after another, grouped by word so long titles wrap between words, never inside one. */
function Letters({ text }: { text: string }) {
  let i = 0;
  return (
    <>
      {text.split(' ').map((word, w) => (
        <span key={w} className="stage-final-word">
          {[...word].map((ch) => (
            <span key={i} className="stage-letter" style={{ ['--i' as string]: i++ }}>{ch}</span>
          ))}
        </span>
      ))}
    </>
  );
}

/** Confetti for a win: fired up from both bottom corners (fixed per piece). */
function Confetti() {
  const pieces = [];
  for (let i = 0; i < CANNON * 2; i++) {
    const left = i % 2 === 0;
    const k = Math.floor(i / 2);
    pieces.push(
      <span
        key={`c${i}`}
        className={`stage-cannon ${left ? 'stage-cannon-l' : 'stage-cannon-r'}`}
        style={{
          ['--c' as string]: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
          ['--tx' as string]: `${(left ? 1 : -1) * (14 + ((k * 7) % 40))}cqw`,
          ['--ty' as string]: `${-(45 + ((k * 11) % 40))}cqh`,
          ['--r' as string]: `${(k % 2 ? 1 : -1) * (540 + (k % 4) * 180)}deg`,
          ['--d' as string]: `${0.1 + (k % 6) * 0.05}s`,
          ['--t' as string]: `${2.4 + (k % 5) * 0.3}s`,
        }}
      />,
    );
  }
  return <span className="stage-confetti" aria-hidden>{pieces}</span>;
}

/** Firework bursts popping around the view, one after another. */
function Fireworks() {
  return (
    <span className="stage-fireworks" aria-hidden>
      {FIREWORKS.map((f, i) => (
        <span key={i} className="stage-firework" style={{ left: `${f.x}%`, top: `${f.y}%`, ['--d' as string]: `${f.delay}s`, ['--c' as string]: f.colour }}>
          <span className="stage-firework-core" />
          {Array.from({ length: SPARKS }, (_, j) => (
            <span key={j} className="stage-firework-spark" style={{ ['--a' as string]: `${(360 / SPARKS) * j}deg` }} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** Little stars twinkling around the title. */
function Twinkles() {
  return (
    <span className="stage-twinkles" aria-hidden>
      {Array.from({ length: TWINKLES }, (_, i) => (
        <span
          key={i}
          className="stage-twinkle"
          style={{
            left: `${8 + ((i * 29) % 84)}%`,
            top: `${i % 2 ? 8 + (i % 3) * 6 : 78 + (i % 3) * 6}%`,
            ['--d' as string]: `${0.8 + (i % 4) * 0.35}s`,
          }}
        >
          ✦
        </span>
      ))}
    </span>
  );
}

/**
 * The end-of-match message over the field, shared by both games: YOU WON / YOU LOST online, "<TEAM> WIN" offline.
 * A win is a full celebration (flash, trophy, gold title with a rippling shine, counter-spinning rays, confetti
 * cannons, fireworks and twinkles); a loss slams down in red, shakes the view and sags; a tie just drops in.
 */
export function StageFinalOverlay({ final, long }: { final: StageFinal; long?: boolean }) {
  const won = final.tone === 'won';
  return (
    <div className={`stage-final stage-final-${final.tone}`} role="status" aria-label={`${final.title}${final.margin ? `, ${final.margin}` : ''}`}>
      {final.tone !== 'tie' && <span className={`stage-flash stage-flash-${won ? 'won' : 'out'}`} aria-hidden />}
      {won && <span className="stage-flash stage-flash-white" aria-hidden />}
      {won && <Fireworks />}
      {won && <Confetti />}
      <span className="stage-final-head" aria-hidden>
        {won && <StageBurst />}
        {won && <span className="stage-final-halo" />}
        {won && <span className="stage-final-rays-2" />}
        {won && <Twinkles />}
        {won && <span className="stage-final-trophy">🏆</span>}
        <span className={`stage-final-title ${long ? 'stage-final-long' : ''}`}>
          <Letters text={final.title} />
        </span>
      </span>
      {final.margin && <span className="stage-final-margin" aria-hidden>{final.margin}</span>}
    </div>
  );
}
