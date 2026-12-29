export type EluentCollectionType = string | boolean | number | undefined;

export type EluentCollectionValue<Type = EluentCollectionType> = readonly Type[] | Type;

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

    #foreach(key: string, offset: number, count: number | undefined, fn: (value: string, index: number, key: string) => boolean | void): string {
        key = this.normalizeKey(key);

        count ??= Infinity;

        if (count < 1) return key;

        let found = 0;

        for (let index = 0; index < this.#entries.length; index++) {
            const entry = this.#entries[index];
            if (entry[0] !== key || found++ < offset)
                continue;
            else if (fn(entry[1], index, key) === false || --count <= 0)
                break;
        }

        return key;
    }

    #add(key: string, values: EluentCollectionValue, entries: EluentCollectionEntry[]) {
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

    add(input: EluentCollectionInput): this;
    add(key: string, values: EluentCollectionValue): this;
    add(keyOrInput: string | EluentCollectionInput, values?: EluentCollectionValue): this {
        const entries = [...this.#entries];

        if (typeof keyOrInput === 'string') {
            this.#add(keyOrInput, values, entries);
        }
        else {
            const input = Symbol.iterator in keyOrInput ? keyOrInput : Object.entries(keyOrInput);

            for (const entry of input) {
                if (entry[1] !== undefined)
                    this.#add(entry[0], entry[1], entries);
            }
        }

        const clone = this.clone();

        clone.#entries = Object.freeze(entries);

        return clone;
    }

    #modify(replace: boolean, key: string, values: EluentCollectionValue<EluentCollectionType | null>, offset: number = 0, count?: number): this {
        values = Array.isArray(values) ? values : [values];

        if (values.length === 0) return replace ? this.remove(key, undefined, offset, count) : this;

        const entries: EluentCollectionEntry[] = [];

        let last = 0;

        let current = 0;

        key = this.#foreach(key, offset, count, (_v, i, k) => {
            const value = values[current];

            if (value !== undefined || current >= values.length) {
                entries.push(...this.#entries.slice(last, i));

                last = i + 1;

                if (value !== null && value !== undefined)
                    entries.push(Object.freeze([k, this.normalizeValue(value!)]));
            }

            return ++current < values.length || replace;

        });

        if (last < this.#entries.length)
            entries.push(...this.#entries.slice(last));

        if (current < values.length)
            entries.push(...values.slice(current).filter(v => v != null).map(v => Object.freeze([key, this.normalizeValue(v)] as const)));

        const clone = this.clone();

        clone.#entries = Object.freeze(entries);

        return clone;
    }

    set(key: string, values: EluentCollectionValue<EluentCollectionType | null>, offset: number = 0): this {
        return this.#modify(false, key, values, offset);
    }

    replace(key: string, values: EluentCollectionValue<EluentCollectionType | null>, offset: number = 0, count?: number): this {
        return this.#modify(false, key, values, offset, count);
    }

    remove(key: string, value?: EluentCollectionType, offset: number = 0, count?: number): this {
        if (value !== undefined) value = this.normalizeValue(value);

        const entries: EluentCollectionEntry[] = [];

        let last = 0;

        this.#foreach(key, offset, count, (v, i) => {
            if (value === undefined || value === v) {
                if (i > last)
                    entries.push(...this.#entries.slice(last, i));

                last = i + 1;
            }
        });

        if (last === 0)
            return this;

        if (last < this.#entries.length)
            entries.push(...this.#entries.slice(last));

        const clone = this.clone();

        clone.#entries = Object.freeze(entries);

        return clone;
    }

    has(key: string, value?: EluentCollectionType): boolean {
        if (value !== undefined) value = this.normalizeValue(value);

        let found: boolean = false;

        this.#foreach(key, 0, undefined, v => {
            if (value === undefined || v === value) {
                found = true;
                return false;
            }
            else {
                return;
            }
        });

        return found;
    }

    count(key: string): number {
        let count: number = 0;

        this.#foreach(key, 0, undefined, () => { count++; });

        return count;
    }

    get(key: string, offset: number = 0): string | undefined {
        let result: string | undefined;

        this.#foreach(key, offset, 1, v => { result = v; });

        return result;
    }

    getAll(key: string, offset: number = 0, count?: number): string[] {
        const results: string[] = [];

        this.#foreach(key, offset, count, v => { results.push(v); });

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