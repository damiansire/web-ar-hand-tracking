/** Whether the person turned all of it off, kept in this computer until they turn it on. */
const KEY = 'off';

export async function turnOff(isOff: boolean): Promise<void> {
  await chrome.storage.local.set({ [KEY]: isOff });
}

/** If it cannot be read it is off: nobody wants a surprise in the call where they turned it off. */
export async function isOff(): Promise<boolean> {
  try {
    const { [KEY]: off } = await chrome.storage.local.get(KEY);
    return off === true;
  } catch (error) {
    console.warn('It cannot be known if it is off.', error);
    return true;
  }
}
