export type EluentCollectionType = string | boolean | number | undefined;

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

export abstract class EluentCollection implements Iterable<EluentCollectionEntry> {
    #entries: readonly EluentCollectionEntry[] = empty;

    get size() { return this.#entries.length; }

    #append(key: string, values: EluentCollectionValue, entries: EluentCollectionEntry[]) {
        let resolvedKey: string | undefined;

        if (values instanceof Array) {
            for (const value of values) {
                if (value !== undefined)
                    entries.push(Object.freeze([resolvedKey ??= this.normalizeKey(key), this.normalizeValue(value)]));
            }
        }
        else {
            if (values !== undefined)
                entries.push(Object.freeze([this.normalizeKey(key), this.normalizeValue(values)]));
        }
    }

    append(input: EluentCollectionInput): this;
    append(key: string, values: EluentCollectionValue): this;
    append(keyOrInput: string | EluentCollectionInput, values?: EluentCollectionValue): this {
        const entries = [...this.#entries];

        if (typeof keyOrInput === 'string') {
            this.#append(keyOrInput, values, entries);
        }
        else {
            const input = Symbol.iterator in keyOrInput ? keyOrInput : Object.entries(keyOrInput);

            for (const entry of input) {
                if (entry[1] !== undefined)
                    this.#append(entry[0], entry[1], entries);
            }
        }

        const clone = this.clone();

        clone.#entries = Object.freeze(entries);

        return clone;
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

        let found = 0;

        for (const entry of this.#entries)
            if (entry[0] === key) {
                if (found === offset)
                    return entry[1];
                else
                    found++;
            }

        return undefined;
    }

    getAll(key: string, offset: number = 0, count?: number): string[] {
        count ??= Infinity;

        if (count < 1) return [];

        key = this.normalizeKey(key);

        let results: string[] = [];

        let found = 0;

        for (const entry of this.#entries)
            if (entry[0] === key) {
                if (found < offset) {
                    found++;
                }
                else {
                    results.push(entry[1]);

                    if (results.length === count) break;
                }
            }

        return results;
    }

    keys() { return entryKeys(this.#entries); }

    values() { return entryValues(this.#entries); }

    entries() { return this.#entries.values(); }

    [Symbol.iterator]() { return this.#entries.values(); }


    protected abstract normalizeKey(key: string): string;

    protected abstract normalizeValue(value: NonNullable<EluentCollectionType>): string;

    protected abstract clone(): this;
}