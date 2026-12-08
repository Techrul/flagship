// "About this game": the creator's own Instructions and Notes and Credits from Scratch, shown as plain text.
// Used by the Store's details and the library's "About & controls".
import { aboutText } from '../../shared/store';

/** Fills `box` with the two parts (skipping empty ones). Long parts are clamped with a "Show more" button. */
export function renderAbout(box: HTMLElement, about: { instructions: string; description: string }, emptyText: string): void {
  const parts: [string, string][] = [
    ['Instructions', aboutText(about.instructions)],
    ['Notes and Credits', aboutText(about.description)],
  ];
  const shown = parts.filter(([, body]) => body);
  if (!shown.length) {
    aboutMessage(box, emptyText);
    return;
  }
  box.replaceChildren(...shown.map(([label, body]) => {
    const part = document.createElement('div');
    part.className = 'about-part';
    const head = document.createElement('h4');
    head.textContent = label;
    const text = document.createElement('p');
    text.className = 'about-text';
    text.textContent = body; // plain text only: links and markup stay as text
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'link-button about-more';
    more.textContent = 'Show more';
    more.hidden = true;
    more.addEventListener('click', () => {
      const open = text.classList.toggle('open');
      more.textContent = open ? 'Show less' : 'Show more';
    });
    part.append(head, text, more);
    return part;
  }));
  // Only offer "Show more" where the text is actually cut off (needs layout, so after it's on screen).
  requestAnimationFrame(() => {
    for (const part of box.querySelectorAll('.about-part')) {
      const text = part.querySelector<HTMLElement>('.about-text')!;
      part.querySelector<HTMLElement>('.about-more')!.hidden = text.scrollHeight <= text.clientHeight + 2;
    }
  });
}

/** A one-line state in the About box (loading, nothing written, couldn't load). */
export function aboutMessage(box: HTMLElement, message: string): void {
  const p = document.createElement('p');
  p.className = 'about-empty dim';
  p.textContent = message;
  box.replaceChildren(p);
}
