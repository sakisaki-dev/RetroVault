import { CHANGE_EVENT, readCollection } from '@/utils/collection';
import { activeIcon } from '@/utils/economy';

/**
 * The Home Screen icon colourway (economy.ts: m-icon-gold, m-icon-ice). The colourways are prebuilt recolours of the
 * standard icons (`public/icon-sets/gold|ice/`, scripts/build_icon_colourways.py); picking one swaps the page's
 * apple-touch-icon, favicon and manifest links. iOS reads the icon only when the app is added to the Home Screen, so an
 * installed app keeps its old icon until it is added again (after a Collection -> Backup).
 */
const BASE = import.meta.env.BASE_URL;
const V = 'kickoff';
const FILES = { 'link[rel="apple-touch-icon"]': 'apple-touch-icon.png', 'link[rel="icon"][sizes="32x32"]': 'favicon-32.png', 'link[rel="icon"][type="image/x-icon"]': 'favicon.ico', 'link[rel="manifest"]': 'manifest.webmanifest' };

export const applyAppIcon = (): void => {
  if (typeof document === 'undefined') return;
  let cw: string | undefined;
  try {
    cw = activeIcon(readCollection());
  } catch {
    return;
  }
  const dir = cw ? `${BASE}icon-sets/${cw}/` : BASE;
  for (const [sel, file] of Object.entries(FILES)) {
    document.querySelectorAll<HTMLLinkElement>(sel).forEach((l) => {
      const href = `${dir}${file}?v=${V}`;
      if (l.getAttribute('href') !== href) l.setAttribute('href', href);
    });
  }
};

/** Applies the picked colourway now and whenever the collection changes. */
export const installAppIcon = (): void => {
  applyAppIcon();
  window.addEventListener(CHANGE_EVENT, applyAppIcon);
};
