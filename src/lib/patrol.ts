/** Les patrouilles se partagent les côtés, en laissant les 30 % centraux au personnage. */
export function patrolLanes(width: number, spriteWidths: readonly number[]) {
  const padding = 8;
  const gap = 10;
  const side = width * 0.35;
  const split = Math.ceil(spriteWidths.length / 2);
  const groups = [spriteWidths.slice(0, split), spriteWidths.slice(split)].map((bodies) => {
    const space = Math.max(0, side - padding - gap * (bodies.length - 1));
    const total = bodies.reduce((sum, size) => sum + size, 0);
    // Garder de quoi marcher même du côté le plus chargé.
    const reserve = Math.min(8 * bodies.length, space / 4);
    return { bodies, space, total, scale: total ? (space - reserve) / total : 1 };
  });
  const scale = Math.min(1, groups[0].scale, groups[1].scale);
  const lanes = groups.flatMap(({ bodies, space, total }, i) => {
    if (!bodies.length) return [];
    const travel = (space - total * scale) / bodies.length;
    let cursor = i === 0 ? padding : width - side;
    return bodies.map((value) => {
      const body = value * scale;
      const from = cursor + body / 2;
      const to = from + travel;
      cursor += body + travel + gap;
      return { from: (from / width) * 100, to: (to / width) * 100 };
    });
  });
  return { scale, lanes };
}
