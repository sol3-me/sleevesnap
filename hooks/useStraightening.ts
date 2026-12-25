import { useState } from 'react';

const KEY = 'sleevesnap:straighten';

/** Whether photos are squared up to the sleeve's corners. On unless switched off, and remembered on this device. */
export function useStraightening(): [boolean, (isOn: boolean) => void] {
  const [isOn, setIsOn] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const change = (next: boolean) => {
    setIsOn(next);
    try {
      window.localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      // Storage is blocked, so it only lasts for this visit.
    }
  };
  return [isOn, change];
}
