// Only what is used here of what Chrome gives to an extension.

declare const chrome: {
  readonly runtime: {
    getURL(path: string): string;
    readonly onMessage: {
      addListener(
        listener: (message: unknown, sender: unknown, answer: (value: unknown) => void) => void,
      ): void;
    };
    readonly onStartup: { addListener(listener: () => void): void };
  };
  readonly action: {
    readonly onClicked: { addListener(listener: (tab: { id?: number }) => void): void };
    setBadgeText(badge: { text: string }): Promise<void>;
    setTitle(title: { title: string }): Promise<void>;
  };
  readonly tabs: {
    getCurrent(): Promise<{ readonly id?: number } | undefined>;
    create(tab: { url: string }): Promise<unknown>;
    sendMessage(tab: number, message: unknown, only?: { frameId: number }): Promise<unknown>;
  };
  readonly storage: {
    readonly local: {
      /** Without a key, everything. */
      get(key?: string): Promise<Record<string, unknown>>;
      remove(keys: string[]): Promise<void>;
      set(items: Record<string, unknown>): Promise<void>;
      setAccessLevel(level: { accessLevel: 'TRUSTED_CONTEXTS' }): Promise<void>;
    };
    readonly onChanged: { addListener(listener: () => void): void };
  };
};
