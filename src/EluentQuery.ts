import { EluentCollection, EluentCollectionAction, EluentCollectionIterable, EluentCollectionType } from "./EluentCollection";
import { EluentTextType, parseText } from "./EluentText";

const parseQueryText = (text: string, input: EluentTextType): string =>
    input === 'encoded' ? decodeURIComponent(text.replace(/\+/g, ' ')) : text;

const extractQuery = (query: string, input: EluentTextType): EluentCollectionIterable => {
    query = query.trim();

    if (query.startsWith('?'))
        query = query.slice(1);

    return query.split('&').values().filter(Boolean).map(entry => {
        const index = entry.indexOf('=');

        return index === -1
            ? [parseQueryText(entry, input), '']
            : [
                parseQueryText(entry.slice(0, index), input),
                parseQueryText(entry.slice(index + 1), input)
            ];
    });
};

export class EluentQuery extends EluentCollection {
    #params: URLSearchParams | undefined;

    applyQueryString(query: string, input: EluentTextType, action: EluentCollectionAction) {
        return this.apply(extractQuery(query, input), action);
    }    
    addQueryString(query: string, input: EluentTextType) {
        return this.apply(extractQuery(query, input), 'add');
    }
    setQueryString(query: string, input: EluentTextType) {
        return this.apply(extractQuery(query, input), 'set');
    }
    replaceQueryString(query: string, input: EluentTextType) {
        return this.apply(extractQuery(query, input), 'replace');
    }    
    resetQueryString(query: string, input: EluentTextType) {
        return this.apply(extractQuery(query, input), 'reset');
    }
    

    protected override normalizeKey(key: string): string {
        return parseText(key, 'plain');
    }

    protected override normalizeValue(value: NonNullable<EluentCollectionType>): string {
        return parseText(value.toString(), 'plain');
    }

    protected override clone(): this {
        return new EluentQuery() as this;
    }

    get #searchparams(): URLSearchParams {
        return (this.#params ??= new URLSearchParams([...this] as unknown as string[][]));
    }


    toURLSearchParams(): URLSearchParams { return new URLSearchParams(this.#searchparams); }

    toQueryString(): string { return this.#searchparams.toString(); }

    override toString() { return this.toQueryString(); }

    static get empty() { return this.#empty; }; static #empty = new EluentQuery();
}

