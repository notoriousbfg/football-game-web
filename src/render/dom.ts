/** Small helpers for the screens that are built out of ordinary page elements. */

/** Makes an element with a class and some text. */
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  return made;
}

/** A button that does `onClick`. The Tab key skips it, as it does all the game's buttons. */
export function button(text: string, onClick: () => void, className = ''): HTMLButtonElement {
  const made = element('button', className, text);
  made.type = 'button';
  made.tabIndex = -1;
  made.addEventListener('click', onClick);
  return made;
}

/** An amount of money, shortened: £85K, £1.2M. */
export function money(pounds: number): string {
  if (pounds >= 1_000_000) return `£${(pounds / 1_000_000).toFixed(1)}M`;
  return `£${Math.round(pounds / 1000)}K`;
}

/** 1 -> "1ST", 2 -> "2ND", 11 -> "11TH". */
export function ordinal(place: number): string {
  const lastTwo = place % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${place}TH`;
  return `${place}${['TH', 'ST', 'ND', 'RD'][place % 10] ?? 'TH'}`;
}
