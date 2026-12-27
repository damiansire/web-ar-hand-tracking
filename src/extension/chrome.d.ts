// Only what is used here of what Chrome gives to an extension.

declare const chrome: {
  readonly runtime: {
    getURL(path: string): string;
    readonly onMessage: {
      addListener(
        listener: (message: unknown, sender: unknown, answer: (value: unknown) => void) => void,
      ): void;
    };
  };
  readonly action: {
    readonly onClicked: { addListener(listener: (tab: { id?: number }) => void): void };
  };
  readonly tabs: {
    getCurrent(): Promise<{ readonly id?: number } | undefined>;
    sendMessage(tab: number, message: unknown, only?: { frameId: number }): Promise<unknown>;
  };
  readonly storage: {
    readonly local: {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      setAccessLevel(level: { accessLevel: 'TRUSTED_CONTEXTS' }): Promise<void>;
    };
  };
};
