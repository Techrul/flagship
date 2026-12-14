// Penny (short for pennant), the Flagship mascot: a little flag on a pole with a face, drawn in the theme's colors.
// A flagship is the ship that flies the admiral's flag; Penny is that flag.
// Moods: wave (hello), cheer (done!), sleepy (nothing going on), curious (can't find it), sad (something broke).

export type Mood = 'wave' | 'cheer' | 'sleepy' | 'curious' | 'sad';

const NS = 'http://www.w3.org/2000/svg';

function el(tag: string, attrs: Record<string, string | number>, cls?: string): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (cls) node.setAttribute('class', cls);
  return node;
}

function face(mood: Mood): SVGElement {
  const g = el('g', {}, 'mascot-face');
  const eyes = el('g', {}, 'mascot-eyes');
  if (mood === 'cheer') {
    // Happy closed eyes: ^ ^
    eyes.append(
      el('path', { d: 'M34.5 27.5 Q37.5 22.5 40.5 27.5' }, 'mascot-line'),
      el('path', { d: 'M48.5 26.5 Q51.5 21.5 54.5 26.5' }, 'mascot-line'),
    );
  } else if (mood === 'sad') {
    // Eyes looking down, worried brows.
    eyes.append(
      el('ellipse', { cx: 37.5, cy: 27, rx: 2.5, ry: 3.2 }, 'mascot-eye'),
      el('ellipse', { cx: 51.5, cy: 26, rx: 2.5, ry: 3.2 }, 'mascot-eye'),
      el('path', { d: 'M34 21.5 L40 20' }, 'mascot-line mascot-brow'),
      el('path', { d: 'M48.5 19 L54.5 20.5' }, 'mascot-line mascot-brow'),
    );
  } else if (mood === 'sleepy') {
    eyes.append(
      el('path', { d: 'M34.5 26 Q37.5 28.5 40.5 26' }, 'mascot-line'),
      el('path', { d: 'M48.5 25 Q51.5 27.5 54.5 25' }, 'mascot-line'),
    );
  } else {
    const dx = mood === 'curious' ? 1.4 : 0;
    eyes.append(
      el('ellipse', { cx: 37.5 + dx, cy: 25.5, rx: 2.7, ry: 3.7 }, 'mascot-eye'),
      el('ellipse', { cx: 51.5 + dx, cy: 24.5, rx: 2.7, ry: 3.7 }, 'mascot-eye'),
      el('circle', { cx: 38.4 + dx, cy: 24.2, r: 0.95 }, 'mascot-shine'),
      el('circle', { cx: 52.4 + dx, cy: 23.2, r: 0.95 }, 'mascot-shine'),
    );
  }
  g.append(
    el('ellipse', { cx: 33.5, cy: 31.5, rx: 2.6, ry: 1.6 }, 'mascot-cheek'),
    el('ellipse', { cx: 56.5, cy: 30, rx: 2.6, ry: 1.6 }, 'mascot-cheek'),
    eyes,
  );
  if (mood === 'cheer') g.append(el('path', { d: 'M40 31 Q45 30 50 30.2 Q49 36.5 45 36.6 Q41 36.6 40 31 Z' }, 'mascot-mouth-open'));
  else if (mood === 'curious') g.append(el('ellipse', { cx: 45.5, cy: 32.5, rx: 1.7, ry: 2 }, 'mascot-mouth-open'));
  else if (mood === 'sleepy') g.append(el('path', { d: 'M42.5 32.5 Q45 33.8 47.5 32.2' }, 'mascot-line'));
  else if (mood === 'sad') g.append(el('path', { d: 'M40.5 35 Q45 30.8 49.5 34.4' }, 'mascot-line'));
  else g.append(el('path', { d: 'M40.5 31 Q45 35.5 49.5 30.3' }, 'mascot-line'));
  return g;
}

/** A new mascot drawing. Decorative: screen readers skip it. */
export function mascot(mood: Mood = 'wave', className = ''): SVGSVGElement {
  const svg = el('svg', { viewBox: '0 0 80 92', 'aria-hidden': 'true', focusable: 'false' }) as SVGSVGElement;
  svg.setAttribute('class', `mascot mascot-${mood} ${className}`.trim());
  const cloth = el('g', {}, 'mascot-cloth');
  cloth.append(
    el('path', { d: 'M18 11 C30 5 44 17 68 10 Q71 9.3 71 12.5 L71 43 Q71 45.8 68 46.5 C44 53 30 41 18 47 Z' }, 'mascot-flag'),
    face(mood),
  );
  svg.append(
    el('ellipse', { cx: 15, cy: 86, rx: 11, ry: 3.6 }, 'mascot-shadow'),
    el('rect', { x: 12, y: 7, width: 6, height: 79, rx: 3 }, 'mascot-pole'),
    el('circle', { cx: 15, cy: 6.5, r: 4.2 }, 'mascot-knob'),
    cloth,
  );
  if (mood === 'sleepy') {
    const z = el('text', { x: 62, y: 6 }, 'mascot-z');
    z.textContent = 'z';
    const z2 = el('text', { x: 70, y: 0 }, 'mascot-z mascot-z2');
    z2.textContent = 'z';
    svg.setAttribute('viewBox', '0 -8 80 100');
    svg.append(z, z2);
  }
  if (mood === 'cheer') {
    for (const [x, y, d] of [[4, 22, 0], [75, 52, 0.4], [76, 4, 0.8]] as const) {
      const spark = el('path', { d: `M${x} ${y - 4} L${x + 1.2} ${y - 1.2} L${x + 4} ${y} L${x + 1.2} ${y + 1.2} L${x} ${y + 4} L${x - 1.2} ${y + 1.2} L${x - 4} ${y} L${x - 1.2} ${y - 1.2} Z` }, 'mascot-spark');
      spark.style.animationDelay = `${d}s`;
      svg.append(spark);
    }
  }
  return svg;
}

/** Swaps every <i data-mascot="mood"> placeholder in the page for a drawing. */
export function fillMascots(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('i[data-mascot]').forEach((slot) => {
    const mood = (slot.dataset.mascot || 'wave') as Mood;
    slot.replaceWith(mascot(mood, slot.className));
  });
}
