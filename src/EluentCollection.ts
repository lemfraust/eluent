export type EluentCollectionType = string | boolean | number;


export type EluentCollectionValue<T = EluentCollectionType> = readonly T[] | T;

export type EluentCollectionEntry<T = string> = readonly [key: string, value: T];

export type EluentCollectionIterable<T = EluentCollectionValue> = Iterable<EluentCollectionEntry<T>>;

export type EluentCollectionRecord<T = EluentCollectionValue> = Record<string, T>;

export type EluentCollectionInput<T = EluentCollectionValue> = EluentCollectionIterable<T> | EluentCollectionRecord<T>;


export type EluentCollectionAction = 'add' | 'set' | 'replace' | 'reset';


export type EluentCollectionActionType = EluentCollectionType | undefined | null;

export type EluentCollectionActionValue = EluentCollectionValue<EluentCollectionActionType>;

export type EluentCollectionActionInput = EluentCollectionInput<EluentCollectionActionValue>;


type EluentCollectionActionNormalType = string | undefined | null;

type EluentCollectionActionNormalEntry = EluentCollectionEntry<EluentCollectionActionNormalType>;

type EluentCollectionActionNormalList = Array<EluentCollectionActionNormalEntry | undefined>;


type EluentCollectionKeylist = { indexes: number[], current: number; };

type EluentCollectionKeylistMap = Record<string, EluentCollectionKeylist>;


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

    #normalizeEntry(key: string, value: EluentCollectionActionType): EluentCollectionActionNormalEntry {
        const normal = value != null ? this.normalizeValue(value) : value;

        return Object.freeze([key, normal]);
    };

    #normalize(input: EluentCollectionActionInput, keylistmap: EluentCollectionKeylistMap): EluentCollectionActionNormalList {
        const entries = Symbol.iterator in input ? input : Object.entries(input);

        const normalized: EluentCollectionActionNormalEntry[] = [];

        let count = 0;

        for (const entry of entries) {
            const key = this.normalizeKey(entry[0]);

            const keylist = (keylistmap[key] ??= { indexes: [], current: 0 });

            if (Array.isArray(entry[1])) {
                normalized.push(...Array.from(entry[1], (v): EluentCollectionActionNormalEntry => {
                    keylist.indexes.push(count++);
                    return this.#normalizeEntry(key, v);
                }));
            }
            else {
                keylist.indexes.push(count++);
                normalized.push(this.#normalizeEntry(key, entry[1] as EluentCollectionActionType));
            }
        }

        return normalized;
    };

    #applyInput(input: EluentCollectionActionInput, action: EluentCollectionAction): this {
        const keylistmap: EluentCollectionKeylistMap = Object.create(null);

        const normalized = this.#normalize(input, keylistmap);

        let entries: EluentCollectionEntry[];

        if (action === 'reset') {
            entries = [];
        }
        else if (action === 'add') {
            entries = [...this.#entries];
        }
        else {
            entries = [];

            for (const entry of this.#entries) {
                const keylist = keylistmap[entry[0]];

                if (keylist && keylist.indexes.length) {
                    if (keylist.current < keylist.indexes.length) {
                        const index = keylist.indexes[keylist.current++];

                        const newentry = normalized[index]!;

                        normalized[index] = undefined;

                        if (newentry[1] === null)
                            continue;
                        else if (newentry[1] !== undefined) {
                            entries.push(newentry as EluentCollectionEntry);
                            continue;
                        }
                    }
                    else if (action === 'replace') {
                        continue;
                    }
                }

                entries.push(entry);
            }
        }

        entries.push(...normalized.filter((e): e is EluentCollectionEntry => e !== undefined && e[1] != null));

        const clone = this.clone();

        clone.#entries = Object.freeze(entries);

        return clone;
    }

    #apply(
        keyOrInput: string | EluentCollectionActionInput,
        valuesOrAction: EluentCollectionActionValue | EluentCollectionAction,
        actionArg?: EluentCollectionAction
    ): this {
        return typeof keyOrInput === 'string'
            ? this.#applyInput({ [keyOrInput]: valuesOrAction }, actionArg!)
            : this.#applyInput(keyOrInput, valuesOrAction as EluentCollectionAction);
    }

    apply(input: EluentCollectionActionInput, action: EluentCollectionAction): this;
    apply(key: string, values: EluentCollectionActionValue, action: EluentCollectionAction): this;
    apply(keyOrInput: string | EluentCollectionActionInput, valuesOrAction: EluentCollectionActionValue | EluentCollectionAction, actionArg?: EluentCollectionAction): this {
        return this.#apply(keyOrInput, valuesOrAction, actionArg);
    }

    add(input: EluentCollectionActionInput): this;
    add(key: string, values: EluentCollectionActionValue): this;
    add(keyOrInput: string | EluentCollectionActionInput, values?: EluentCollectionActionValue): this {
        return this.#apply(keyOrInput, values, 'add');
    }
    set(input: EluentCollectionActionInput): this;
    set(key: string, values: EluentCollectionActionValue): this;
    set(keyOrInput: string | EluentCollectionActionInput, values?: EluentCollectionActionValue): this {
        return this.#apply(keyOrInput, values, 'set');
    }
    replace(input: EluentCollectionActionInput): this;
    replace(key: string, values: EluentCollectionActionValue): this;
    replace(keyOrInput: string | EluentCollectionActionInput, values?: EluentCollectionActionValue): this {
        return this.#apply(keyOrInput, values, 'replace');
    }
    reset(input: EluentCollectionActionInput): this;
    reset(key: string, values: EluentCollectionActionValue): this;
    reset(keyOrInput: string | EluentCollectionActionInput, values?: EluentCollectionActionValue): this {
        return this.#apply(keyOrInput, values, 'reset');
    }

    #foreach(key: string, skip: number, limit: number | undefined, fn: (value: string, index: number) => boolean | void): void {
        key = this.normalizeKey(key);

        limit ??= Infinity;

        if (limit < 1) return;

        let found = 0;

        for (let index = 0; index < this.#entries.length; index++) {
            const entry = this.#entries[index];
            if (entry[0] !== key || found++ < skip)
                continue;
            else if (fn(entry[1], index) === false || --limit <= 0)
                break;
        }
    }

    remove(key: string, value?: EluentCollectionType, skip: number = 0, limit?: number): this {
        if (value !== undefined) value = this.normalizeValue(value);

        const entries: EluentCollectionEntry[] = [];

        let last = 0;

        this.#foreach(key, skip, limit, (v, i) => {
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

    has(key: string, value?: EluentCollectionType, skip: number = 0, limit?: number): boolean {
        if (value !== undefined) value = this.normalizeValue(value);

        let found: boolean = false;

        this.#foreach(key, skip, limit, v => {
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

    count(key: string, skip: number = 0): number {
        let count: number = 0;

        this.#foreach(key, skip, undefined, () => { count++; });

        return count;
    }

    get(key: string, skip: number = 0): string | undefined {
        let result: string | undefined;

        this.#foreach(key, skip, 1, v => { result = v; });

        return result;
    }

    getAll(key: string, skip: number = 0, limit?: number): string[] {
        const results: string[] = [];

        this.#foreach(key, skip, limit, v => { results.push(v); });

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