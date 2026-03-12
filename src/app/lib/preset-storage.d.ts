export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export declare function readStoredList<T = unknown>(
  storageKey: string,
  storage?: StorageLike | null,
): T[];

export declare function writeStoredList<T = unknown>(
  storageKey: string,
  values: T[],
  storage?: StorageLike | null,
): void;

export declare function useStoredPresets<T = unknown>(
  storageKey: string,
): [T[], (next: T[] | ((previous: T[]) => T[])) => void];
