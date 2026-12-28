export type EluentAction = 'replace' | 'append';

export type EluentCollectionType = string | boolean | number;

export type EluentCollectionValue = readonly EluentCollectionType[] | EluentCollectionType;

export type EluentCollectionEntry<T = string> = readonly [key: string, value: T];

export type EluentCollectionIterable = Iterable<EluentCollectionEntry<EluentCollectionValue>>;

export type EluentCollectionRecord = Record<string, EluentCollectionValue>;

export type EluentCollectionInput = EluentCollectionIterable | EluentCollectionRecord;


const empty = Object.freeze([]);

function* entryKeys(entries: readonly EluentCollectionEntry[]) {
    for (const entry of entries) yield entry[0];
}

function* entryValues(entries: readonly EluentCollectionEntry[]) {
    for (const entry of entries) yield entry[1];
}

export abstract class EluentCollection<T> implements Iterable<EluentCollectionEntry> {
    #entries: readonly EluentCollectionEntry[] = empty;

    get size() { return this.#entries.length; }

    apply(entries: EluentCollectionInput, action: EluentAction): this {
        throw new Error();
    }

    set(key: string, values: EluentCollectionValue | undefined, offset: number = 0): this {
        throw new Error();
    }

    replace(key: string, values: EluentCollectionValue | undefined, offset: number = 0): this {
        throw new Error();
    }

    append(key: string, values: EluentCollectionValue | undefined): this {
        throw new Error();
    }

    delete(key: string, offset: number = 0, count?: number): this {
        throw new Error();
    }

    has(key: string, value?: EluentCollectionType): boolean {
        key = this.normalizeKey(key);
        if (value !== undefined) value = this.normalizeValue(value);

        for (const entry of this.#entries) {
            if (entry[0] === key) {
                if (value === undefined || entry[1] === value)
                    return true;
            }
        }

        return false;
    }

    count(key: string): number {
        key = this.normalizeKey(key);

        let count = 0;

        for (const entry of this.#entries)
            if (entry[0] === key) count++;

        return count;
    }

    get(key: string, offset: number = 0): string | undefined {
        key = this.normalizeKey(key);

        for (const entry of this.#entries)
            if (entry[0] === key) return entry[1];

        return undefined;
    }

    getAll(key: string, offset: number = 0, count?: number): string[] {
        key = this.normalizeKey(key);

        let results: string[] = [];

        for (const entry of this.#entries)
            if (entry[0] === key) results.push(entry[1]);

        return results;
    }

    keys() { return entryKeys(this.#entries); }

    values() { return entryValues(this.#entries); }

    entries() { return this.#entries.values(); }

    [Symbol.iterator]() { return this.#entries.values(); }


    protected abstract normalizeKey(key: string): string;

    protected abstract normalizeValue(value: EluentCollectionValue): string;

    protected abstract clone(): this;

    abstract compile(): T;
}