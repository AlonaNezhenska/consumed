import { isLookupOn, setLookupOn } from './lookup';

/** The lookup switch as live state, so open forms update when it changes. */
export const lookupSetting = $state({ on: isLookupOn() });

export function setLookup(on: boolean): void {
  setLookupOn(on);
  lookupSetting.on = isLookupOn();
}
