// Only what is used here of what Chrome gives to an extension.

declare const chrome: {
  readonly runtime: {
    getURL(path: string): string;
    readonly onMessage: {
      addListener(
        listener: (
          message: unknown,
          sender: { readonly url?: string },
          answer: (value: unknown) => void,
        ) => void,
      ): void;
    };
    readonly onStartup: { addListener(listener: () => void): void };
    /** The windows of the extension that are open now, of each kind. */
    getContexts(which: { contextTypes: ['POPUP'] }): Promise<readonly unknown[]>;
    /** To the other pages of the extension, and not to its scripts inside of a page. */
    sendMessage(message: unknown): Promise<unknown>;
  };
  readonly action: {
    readonly onClicked: { addListener(listener: (tab: { id?: number }) => void): void };
    setPopup(details: { tabId: number; popup: string }): Promise<void>;
    openPopup(): Promise<void>;
    setBadgeText(badge: { text: string }): Promise<void>;
    setTitle(title: { title: string }): Promise<void>;
  };
  readonly commands: {
    readonly onCommand: {
      addListener(listener: (command: string, tab?: { readonly id?: number }) => void): void;
    };
    /** The keys can be changed by the person, or be empty when another extension has them. */
    getAll(): Promise<readonly { readonly name?: string; readonly shortcut?: string }[]>;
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
      remove(key: string): Promise<void>;
      set(items: Record<string, unknown>): Promise<void>;
      setAccessLevel(level: { accessLevel: 'TRUSTED_CONTEXTS' }): Promise<void>;
    };
    readonly onChanged: { addListener(listener: () => void): void };
  };
};
