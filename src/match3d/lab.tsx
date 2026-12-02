import '@fontsource/russo-one';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { MatchStage, usePrefersReducedMotion, type StageDelivery } from '../components/MatchStage';
import { DEFAULT_KITS, teamKits } from './kits';
import { HIT_ORIGIN, along, boundaryDistance, nearestFielder } from './field';
import { battingLook, fieldLook, playerLook, playerModel } from './look';
import type { ClipKind, Outcome } from './outcome';
import { planDelivery, type DeliveryPlan } from './plan';
import { offShotOf, type OffShot } from './scene/clips';
import type { StageInfo } from './scene/engine';
import { timeline, type Speed, type Timeline } from './timing';

// Dev-only page for tuning the 3D clips: pick an outcome, a seed and a speed.
const CASES: { label: string; o: Outcome }[] = [
  { label: '1', o: { kind: 'ground', runs: 1, check: false, cAndB: false } },
  { label: '2', o: { kind: 'ground', runs: 2, check: false, cAndB: false } },
  { label: '3', o: { kind: 'ground', runs: 3, check: false, cAndB: false } },
  { label: '4', o: { kind: 'four', runs: 4, check: false, cAndB: false } },
  { label: '6', o: { kind: 'six', runs: 6, check: false, cAndB: false } },
  { label: 'Bowled', o: { kind: 'bowled', runs: 0, check: true, how: 'bowled', cAndB: false } },
  { label: 'Caught', o: { kind: 'caught', runs: 0, check: true, how: 'caught', cAndB: false } },
  { label: 'C & B', o: { kind: 'caught', runs: 0, check: true, how: 'caught', cAndB: true } },
  { label: 'LBW', o: { kind: 'lbw', runs: 0, check: true, how: 'lbw', cAndB: false } },
  { label: 'Dot', o: { kind: 'survive', runs: 0, check: true, cAndB: false } },
];
const SPEEDS: (Speed | 'slow')[] = ['normal', 'slow', 'fast', 'online', 'instant', 'reduced'];

/** Lab: the normal clip at a quarter speed, for judging footwork and strokes. */
function slowMo(kind: ClipKind): Timeline {
  const t = timeline(kind, 'normal');
  const k = 4;
  return { die1At: t.die1At * k, die2At: t.die2At === null ? null : t.die2At * k, resultAt: t.resultAt * k, endAt: t.endAt * k, clip: t.clip && { ...t.clip, rate: t.clip.rate / k } };
}

/** Lab: aim a shot at one of the off-side strokes (or leave it where the seed sent it). */
const AIMS: { value: OffShot | 'seed'; label: string; theta: number }[] = [
  { value: 'seed', label: 'Where the seed sends it', theta: 0 },
  { value: 'straight', label: 'Straight drive', theta: 0.05 },
  { value: 'off', label: 'Off drive', theta: -0.5 },
  { value: 'cover', label: 'Cover drive', theta: -1.0 },
  { value: 'cut', label: 'Square cut', theta: -1.6 },
  { value: 'lateCut', label: 'Late cut', theta: -2.25 },
];
const SHOT_NAME: Record<OffShot, string> = { straight: 'straight drive', off: 'off drive', cover: 'cover drive', cut: 'square cut', lateCut: 'late cut' };

/** The same shot sent off at angle theta instead, as far relative to that boundary. */
function aim(plan: DeliveryPlan, theta: number): DeliveryPlan {
  const h = plan.hit;
  if (!h) return plan;
  const k = boundaryDistance(theta) / boundaryDistance(h.theta);
  const dist = (p: { x: number; z: number }) => Math.hypot(p.x - HIT_ORIGIN.x, p.z - HIT_ORIGIN.z);
  if (h.type === 'ground') {
    const hit = { ...h, theta, v0: h.v0 * k, dec: h.dec * k, maxS: h.maxS * k };
    const stop = Math.min((hit.v0 * hit.v0) / (2 * hit.dec), hit.maxS);
    return { ...plan, hit, fielder: plan.fielder === null ? null : nearestFielder(along(HIT_ORIGIN, theta, stop)) };
  }
  if (h.type === 'air') {
    const land = along(HIT_ORIGIN, theta, dist(h.land) * k);
    return { ...plan, hit: { ...h, theta, land, rollMax: h.rollMax * k }, fielder: plan.fielder === null ? null : nearestFielder(land) };
  }
  if (plan.cAndB) return plan;
  const d = dist(h.catchAt);
  const c = along(HIT_ORIGIN, theta, d);
  const catchAt = { x: c.x, y: h.catchAt.y, z: c.z };
  return { ...plan, hit: { ...h, theta, catchAt }, fielder: nearestFielder(c) };
}

function Lab() {
  const reduced = usePrefersReducedMotion();
  const [seed, setSeed] = useState(1);
  const [speed, setSpeed] = useState<Speed | 'slow'>(reduced ? 'reduced' : 'normal');
  const [useTeams, setUseTeams] = useState(true);
  // The rigged players (the default), or ?capsule for the older capsule players. Changing it rebuilds the stage (the key below).
  const [rigged, setRigged] = useState(() => !new URLSearchParams(location.search).has('capsule'));
  playerModel.rigged = rigged;
  // Shirt badges (on by default; ?nobadges turns them off from the address bar).
  const [badges, setBadges] = useState(() => !new URLSearchParams(location.search).has('nobadges'));
  playerModel.badges = badges;
  // The lean build (on by default; ?bulky turns it off from the address bar to compare).
  const [lean, setLean] = useState(() => !new URLSearchParams(location.search).has('bulky'));
  playerModel.lean = lean;
  // The new player model (lab only: off in both games). On here by default; ?v1 shows the current one.
  const [v2, setV2] = useState(() => !new URLSearchParams(location.search).has('v1'));
  playerModel.v2 = v2;
  // The marks painted on the grass (on by default; ?plain turns them off from the address bar).
  const [dice, setDice] = useState(() => !new URLSearchParams(location.search).has('plain'));
  fieldLook.dieMarks = dice;
  // Player look upgrades (on in the games too): ?oldlook turns them all off from the address bar to compare.
  const [rim, setRim] = useState(() => !new URLSearchParams(location.search).has('oldlook'));
  playerLook.rimLight = rim;
  const [contact, setContact] = useState(() => !new URLSearchParams(location.search).has('oldlook'));
  playerLook.contactShadows = contact;
  const [trim, setTrim] = useState(() => !new URLSearchParams(location.search).has('oldlook'));
  playerLook.kitTrim = trim;
  const [outward, setOutward] = useState(() => !new URLSearchParams(location.search).has('oldlook'));
  playerLook.outwardTubes = outward;
  const [detail, setDetail] = useState(() => !new URLSearchParams(location.search).has('oldlook'));
  playerLook.detail = detail;
  const [faces, setFaces] = useState(() => !new URLSearchParams(location.search).has('oldlook'));
  playerLook.faces = faces;
  // The off-side strokes and footwork (on by default; ?oneshot switches back to the single drive), and a close-up of the batter.
  const [shots, setShots] = useState(() => !new URLSearchParams(location.search).has('oneshot'));
  battingLook.offShots = shots;
  const [closeUp, setCloseUp] = useState(false);
  battingLook.closeUp = closeUp;
  const [aimAt, setAimAt] = useState<OffShot | 'seed'>('seed');
  const [d, setD] = useState<StageDelivery | null>(null);
  const [info, setInfo] = useState<StageInfo | null>(null);
  const kits = useTeams ? teamKits({ short: 'COB', color: '#c0392b' }, { short: 'FAL', color: '#f1c40f' }) : DEFAULT_KITS;

  const play = (o: Outcome, s = seed) => {
    const seeded = planDelivery(o, s);
    const a = AIMS.find((x) => x.value === aimAt)!;
    const plan = aimAt === 'seed' ? seeded : aim(seeded, a.theta);
    setD({ key: `${o.kind}-${s}-${performance.now()}`, plan, timeline: speed === 'slow' ? slowMo(o.kind as ClipKind) : timeline(o.kind as ClipKind, speed), startedAt: performance.now(), numbers: { striker: 4, nonStriker: 7, bowler: 10, fielder: 3 } });
  };

  return (
    <div className="screen" style={{ maxWidth: 1100 }}>
      <h2>3D clip lab</h2>
      <MatchStage key={`${v2 ? 'v2' : 'v1'}-${rigged ? 'rigged' : 'capsule'}-${dice ? 'dice' : 'plain'}-${badges ? 'badges' : ''}-${lean ? 'lean' : ''}-${rim ? 'rim' : ''}-${contact ? 'contact' : ''}-${trim ? 'trim' : ''}-${outward ? 'out' : ''}-${detail ? 'detail' : ''}-${faces ? 'faces' : ''}`} delivery={d} kits={kits} onSkip={() => d && setD({ ...d, skipped: true })} onInfo={setInfo} />
      <div className="sim-row" style={{ marginTop: 10 }}>
        {CASES.map((c) => (
          <button key={c.label} className="btn btn-sm" onClick={() => play(c.o)}>{c.label}</button>
        ))}
        <button className="btn btn-sm" onClick={() => { const s = seed + 1; setSeed(s); if (d) play(CASES.find((c) => c.o.kind === d.plan.kind && c.o.cAndB === d.plan.cAndB && (c.o.kind !== 'ground' || c.o.runs === d.plan.runs))!.o, s); }}>Next seed</button>
      </div>
      <div className="sim-row">
        <label className="small">Seed <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} style={{ width: 80 }} /></label>
        <label className="small">Speed{' '}
          <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed | 'slow')}>{SPEEDS.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <label className="small"><input type="checkbox" checked={shots} onChange={(e) => setShots(e.target.checked)} /> Off-side shots and footwork (untick for the single drive)</label>
        <label className="small"><input type="checkbox" checked={closeUp} onChange={(e) => setCloseUp(e.target.checked)} /> Batter close-up</label>
        <label className="small">Aim{' '}
          <select value={aimAt} onChange={(e) => setAimAt(e.target.value as OffShot | 'seed')}>{AIMS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
        </label>
        <label className="small"><input type="checkbox" checked={v2} onChange={(e) => setV2(e.target.checked)} /> New player model (lab only)</label>
        <label className="small"><input type="checkbox" checked={rim} onChange={(e) => setRim(e.target.checked)} /> Rim light (new)</label>
        <label className="small"><input type="checkbox" checked={contact} onChange={(e) => setContact(e.target.checked)} /> Contact shadows (new)</label>
        <label className="small"><input type="checkbox" checked={outward} onChange={(e) => setOutward(e.target.checked)} /> Torso right way out (fix)</label>
        <label className="small"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> Hands, gloves, shoes, pads, helmet (new)</label>
        <label className="small"><input type="checkbox" checked={faces} onChange={(e) => setFaces(e.target.checked)} /> Faces, beards, hair, heights (new)</label>
        <label className="small"><input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} /> Kit trim (new)</label>
        <label className="small"><input type="checkbox" checked={lean} onChange={(e) => setLean(e.target.checked)} /> Lean build</label>
        <label className="small"><input type="checkbox" checked={badges} onChange={(e) => setBadges(e.target.checked)} /> Shirt badges</label>
        <label className="small"><input type="checkbox" checked={dice} onChange={(e) => setDice(e.target.checked)} /> Marks on the grass</label>
        <label className="small"><input type="checkbox" checked={rigged} onChange={(e) => setRigged(e.target.checked)} /> Rigged players (untick for the old capsules)</label>
        <label className="small"><input type="checkbox" checked={useTeams} onChange={(e) => setUseTeams(e.target.checked)} /> Team kits (red v yellow)</label>
        {d && <span className="small muted">result at {d.timeline.resultAt} ms · {d.plan.label.text} {d.plan.label.sub ?? ''}{offShotOf(d.plan) ? ` · ${SHOT_NAME[offShotOf(d.plan)!]}` : ''}</span>}
        {info && <span className="small muted">{info.fps} fps · {info.calls} draw calls · {Math.round(info.triangles / 1000)}k triangles</span>}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Lab />);
