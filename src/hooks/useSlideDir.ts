import { useRef } from 'react';

/**
 * Which way a sub-tab change moved along its bar: 1 = to a tab further right (the page enters from the right), -1 =
 * further left, 0 = no change yet (the default rise). Read during render (like Index's tab direction), so the new page's first frame
 * already carries it: the tap's motion starts at once and nothing waits on data.
 */
export const useSlideDir = (index: number): -1 | 0 | 1 => {
  const ref = useRef({ index, dir: 0 as -1 | 0 | 1 });
  if (ref.current.index !== index) {
    const dir = Math.sign(index - ref.current.index) as -1 | 1;
    ref.current = { index, dir: dir };
  }
  return ref.current.dir;
};
