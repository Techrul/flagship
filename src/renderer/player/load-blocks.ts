// The loading screen's little script: code blocks that snap onto a stack as the game's images and sounds
// get ready. Generic puzzle-piece blocks in Flagship's own colors (not Scratch's artwork); the last one
// snaps on when loading is done.

const NS = 'http://www.w3.org/2000/svg';
const H = 20;            // block body height
const NOTCH = [10, 22];  // where the snap notch sits along the top (and the tab along the bottom)
const COLORS = ['var(--accent)', '#5b8def', '#a07cf0', '#e06fb4', '#f0a63a', '#5fbf7a', '#45b8d9', '#f07a5a'];
// Each block: its width and the "text" inside, as [kind, width] pieces (a word or a round input).
const SHAPES: { w: number; parts: ['word' | 'input', number][] }[] = [
  { w: 118, parts: [['word', 30], ['input', 22], ['word', 34]] },
  { w: 96, parts: [['word', 40], ['input', 26]] },
  { w: 132, parts: [['word', 26], ['word', 30], ['input', 30]] },
  { w: 86, parts: [['word', 52]] },
  { w: 124, parts: [['word', 34], ['input', 20], ['word', 26]] },
  { w: 104, parts: [['word', 22], ['input', 34]] },
  { w: 92, parts: [['word', 44], ['word', 14]] },
];
export const BLOCK_COUNT = SHAPES.length + 1; // plus the starting "hat" block

function blockPath(w: number, hat: boolean): string {
  const [a, b] = NOTCH;
  // Top edge: a rounded hump for the hat, else a notch the block above snaps into.
  const top = hat
    ? `M0 ${H * 0.55} C 6 -2, 30 -2, 40 ${H * 0.55 - 4} L ${w - 4} ${H * 0.55 - 4} Q ${w} ${H * 0.55 - 4} ${w} ${H * 0.55}`
    : `M0 4 Q0 0 4 0 L${a} 0 L${a + 3} 3.5 L${b - 3} 3.5 L${b} 0 L${w - 4} 0 Q${w} 0 ${w} 4`;
  const bottom = hat ? H * 0.55 + H : H;
  return `${top} L${w} ${bottom - 4} Q${w} ${bottom} ${w - 4} ${bottom} L${b} ${bottom} L${b - 3} ${bottom + 3.5} L${a + 3} ${bottom + 3.5} L${a} ${bottom} L4 ${bottom} Q0 ${bottom} 0 ${bottom - 4} Z`;
}

function block(index: number): SVGSVGElement {
  const hat = index === 0;
  const shape = hat ? { w: 110, parts: [['word', 28], ['word', 46]] as ['word' | 'input', number][] } : SHAPES[(index - 1) % SHAPES.length];
  const top = hat ? H * 0.55 - 4 : 0;
  const height = (hat ? H * 0.55 + H : H) + 4;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${shape.w} ${height}`);
  svg.setAttribute('width', String(shape.w));
  svg.setAttribute('height', String(height));
  svg.setAttribute('class', 'lblock');
  svg.style.setProperty('--block', COLORS[index % COLORS.length]);
  const body = document.createElementNS(NS, 'path');
  body.setAttribute('d', blockPath(shape.w, hat));
  body.setAttribute('class', 'lblock-body');
  svg.append(body);
  // The "text": light pills for words, darker ones for inputs.
  let x = 9;
  const mid = hat ? 20 : H / 2;
  for (const [kind, w] of shape.parts) {
    const pill = document.createElementNS(NS, 'rect');
    const h = kind === 'input' ? 12 : 5;
    pill.setAttribute('x', String(x));
    pill.setAttribute('y', String(mid - h / 2));
    pill.setAttribute('width', String(w));
    pill.setAttribute('height', String(h));
    pill.setAttribute('rx', String(h / 2));
    pill.setAttribute('class', kind === 'input' ? 'lblock-input' : 'lblock-word');
    svg.append(pill);
    x += w + 6;
  }
  // Blocks below the hat tuck up under the one above, so the tab sits in the notch.
  svg.style.marginTop = index === 0 ? '0' : '-4px';
  return svg;
}

/** A stack that grows from 1 block (just started) to BLOCK_COUNT (loaded). */
export function createLoadStack(container: HTMLElement): (fraction: number) => void {
  let shown = 0;
  return (fraction: number) => {
    const want = Math.max(1, Math.min(BLOCK_COUNT, 1 + Math.floor(fraction * (BLOCK_COUNT - 1) + 1e-9)));
    // Several at once (a small game loads in a blink): they still snap on one after another.
    for (let i = 0; shown < want; i++) {
      const b = block(shown++);
      b.style.animationDelay = `${i * 70}ms`;
      container.append(b);
    }
  };
}
