/** Pips on each face, as cells 1-9 of a 3x3 grid (row by row). */
const FACES: Record<number, number[]> = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

/**
 * A flat die face at the left of a column-menu item (.dice-menu in styles.css), in both games: the items count one
 * to six down the menu, and seven comes round to one again.
 */
export function MenuDie({ value }: { value: number }) {
  const face = ((Math.max(1, Math.round(value)) - 1) % 6) + 1;
  return (
    <span className="menu-die" aria-hidden>
      {FACES[face].map((c) => (
        <span
          key={c}
          className={face === 1 ? 'menu-pip menu-pip-red' : 'menu-pip'}
          style={{ gridArea: `${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}` }}
        />
      ))}
    </span>
  );
}
