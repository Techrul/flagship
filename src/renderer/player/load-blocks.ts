// The loading screen's little script: code blocks that snap onto a stack as the game's images and sounds
// get ready. Generic puzzle-piece blocks in Flagship's own colors (not Scratch's artwork); the last one
// snaps on when loading is done. Somewhere in it an "if" block snaps on whole (with an empty gap), then the
// next block or two drop into it and it stretches around them, like dragging blocks into an "if" in Scratch.
// Where it sits changes each time.

const NS = 'http://www.w3.org/2000/svg';
const H = 20;            // block body height
const NOTCH = [10, 22];  // where the snap notch sits along the top (and the tab along the bottom)
const ARM = 16;          // how far blocks inside an "if" are pushed in (the width of its left side)
const END = 12;          // height of the "if" block's bottom arm
const IF_COLOR = '#f0a63a';
const COLORS = ['var(--accent)', '#5b8def', '#a07cf0', '#e06fb4', '#5fbf7a', '#45b8d9', '#f07a5a'];

type Part = ['word' | 'input', number];
// Plain blocks: their width and the "text" inside, as [kind, width] pieces (a word or a round input).
const SHAPES: { w: number; parts: Part[] }[] = [
  { w: 118, parts: [['word', 30], ['input', 22], ['word', 34]] },
  { w: 96, parts: [['word', 40], ['input', 26]] },
  { w: 124, parts: [['word', 26], ['word', 30], ['input', 30]] },
  { w: 86, parts: [['word', 52]] },
  { w: 112, parts: [['word', 34], ['input', 20], ['word', 22]] },
  { w: 100, parts: [['word', 22], ['input', 34]] },
  { w: 92, parts: [['word', 44], ['word', 14]] },
];

type Piece = 'hat' | 'block' | 'if' | 'inside';
// A few scripts to pick from: 8 steps each. "if" is the whole C block at once; "inside" drops a block into it.
const PLANS: Piece[][] = [
  ['hat', 'block', 'if', 'inside', 'inside', 'block', 'block', 'block'],
  ['hat', 'block', 'block', 'if', 'inside', 'block', 'block', 'block'],
  ['hat', 'if', 'inside', 'inside', 'block', 'block', 'block', 'block'],
  ['hat', 'block', 'if', 'inside', 'block', 'block', 'block', 'block'],
];
export const BLOCK_COUNT = PLANS[0].length;

const [A, B] = NOTCH;
/** A notch along the top edge, starting at x (the block above's tab sits in it). */
const notchTop = (x: number) => `L${x + A} 0 L${x + A + 3} 3.5 L${x + B - 3} 3.5 L${x + B} 0`;
/** A tab along the bottom edge at y, drawn right to left, starting at x (it snaps into the block below). */
const tabBottom = (x: number, y: number) => `L${x + B} ${y} L${x + B - 3} ${y + 3.5} L${x + A + 3} ${y + 3.5} L${x + A} ${y}`;

function plainPath(w: number, hat: boolean): string {
  const top = hat
    ? `M0 ${H * 0.55} C 6 -2, 30 -2, 40 ${H * 0.55 - 4} L ${w - 4} ${H * 0.55 - 4} Q ${w} ${H * 0.55 - 4} ${w} ${H * 0.55}`
    : `M0 4 Q0 0 4 0 ${notchTop(0)} L${w - 4} 0 Q${w} 0 ${w} 4`;
  const bottom = hat ? H * 0.55 + H : H;
  return `${top} L${w} ${bottom - 4} Q${w} ${bottom} ${w - 4} ${bottom} ${tabBottom(0, bottom)} L4 ${bottom} Q0 ${bottom} 0 ${bottom - 4} Z`;
}

/** The "if" block's top arm: a normal top, and underneath, its left side starts going down. */
function ifTopPath(w: number): string {
  return `M0 4 Q0 0 4 0 ${notchTop(0)} L${w - 4} 0 Q${w} 0 ${w} 4 L${w} ${H - 4} Q${w} ${H} ${w - 4} ${H} ${tabBottom(ARM, H)} L${ARM} ${H} L${ARM} ${H + 4} L0 ${H + 4} Z`;
}

/** The "if" block's bottom arm: closes the C, with a notch for the last inside block and a tab for the next one. */
function ifEndPath(w: number): string {
  return `M0 0 L${ARM} 0 ${notchTop(ARM)} L${w - 4} 0 Q${w} 0 ${w} 4 L${w} ${END - 4} Q${w} ${END} ${w - 4} ${END} ${tabBottom(0, END)} L4 ${END} Q0 ${END} 0 ${END - 4} Z`;
}

function el(tag: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function svgOf(w: number, h: number): SVGSVGElement {
  return el('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'lblock' }) as SVGSVGElement;
}

function pills(parent: SVGElement, parts: Part[], x: number, mid: number): void {
  for (const [kind, w] of parts) {
    const h = kind === 'input' ? 12 : 5;
    parent.append(el('rect', { x, y: mid - h / 2, width: w, height: h, rx: h / 2, class: kind === 'input' ? 'lblock-input' : 'lblock-word' }));
    x += w + 6;
  }
}

/** A plain block (or the hat at the top). */
function block(index: number, hat: boolean): SVGSVGElement {
  const shape = hat ? { w: 110, parts: [['word', 28], ['word', 46]] as Part[] } : SHAPES[index % SHAPES.length];
  const svg = svgOf(shape.w, (hat ? H * 0.55 + H : H) + 4);
  svg.append(el('path', { d: plainPath(shape.w, hat), class: 'lblock-body' }));
  pills(svg, shape.parts, 9, hat ? 20 : H / 2);
  svg.style.setProperty('--block', COLORS[index % COLORS.length]);
  return svg;
}

/** The whole "if" block: top arm, a gap that blocks drop into (`.inside`), bottom arm. */
function ifBlock(): { el: HTMLElement; inside: HTMLElement } {
  const wrap = document.createElement('div');
  wrap.className = 'lblock lblock-if';
  wrap.style.setProperty('--block', IF_COLOR);

  const topW = 124;
  const top = svgOf(topW, H + 4);
  top.removeAttribute('class');
  top.append(el('path', { d: ifTopPath(topW), class: 'lblock-body' }));
  // "if", a pointy condition slot (the kind true/false blocks go in), then "then".
  pills(top, [['word', 12]], 9, H / 2);
  top.append(el('path', { d: `M33 ${H / 2} L39 4 L77 4 L83 ${H / 2} L77 ${H - 4} L39 ${H - 4} Z`, class: 'lblock-slot' }));
  pills(top, [['word', 22]], 90, H / 2);
  // Hide the outline where the left side carries on below the arm, so the C reads as one block.
  top.append(el('rect', { x: 0.6, y: H - 1, width: ARM - 0.6, height: 6, class: 'lblock-patch' }));

  const inside = document.createElement('div');
  inside.className = 'lblock-if-inside';

  const endW = 72;
  const end = svgOf(endW, END + 4);
  end.removeAttribute('class');
  end.setAttribute('class', 'lblock-if-end');
  end.append(el('path', { d: ifEndPath(endW), class: 'lblock-body' }));
  end.append(el('rect', { x: 0.6, y: -1, width: ARM - 0.6, height: 2.2, class: 'lblock-patch' }));

  wrap.append(top, inside, end);
  return { el: wrap, inside };
}

/** A stack that grows from 1 block (just started) to BLOCK_COUNT steps (loaded). */
export function createLoadStack(container: HTMLElement, random = Math.random): (fraction: number) => void {
  const plan = PLANS[Math.floor(random() * PLANS.length)];
  let shown = 0;
  let inside: HTMLElement | null = null; // the open "if" block's gap, while blocks are dropping into it
  return (fraction: number) => {
    const want = Math.max(1, Math.min(BLOCK_COUNT, 1 + Math.floor(fraction * (BLOCK_COUNT - 1) + 1e-9)));
    // Several at once (a small game loads in a blink): they still snap on one after another.
    for (let i = 0; shown < want; i++, shown++) {
      const kind = plan[shown];
      let piece: Element;
      let target = container;
      if (kind === 'if') {
        const made = ifBlock();
        piece = made.el;
        inside = made.inside;
      } else if (kind === 'inside' && inside) {
        piece = block(shown, false);
        target = inside;
      } else {
        piece = block(shown, kind === 'hat');
        if (kind === 'block') inside = null;
      }
      const el = piece as HTMLElement | SVGSVGElement;
      // Each piece tucks up under the one above, so the tab sits in the notch (the first block in the "if" gap
      // sits right under its top arm, which already leaves room for that).
      el.style.marginTop = target.childElementCount === 0 ? '0' : '-4px';
      el.style.animationDelay = `${i * 70}ms`;
      target.append(el);
    }
  };
}
