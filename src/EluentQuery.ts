import { EluentCollection, EluentCollectionAction, EluentCollectionIterable, EluentCollectionType } from "./EluentCollection";
import { EluentTextEncoding, parseText } from "./EluentText";

const parseQueryText = (text: string, encoding: EluentTextEncoding): string =>
    encoding === 'encoded' ? decodeURIComponent(text.replace(/\+/g, ' ')) : text;

const extractQuery = (query: string, encoding: EluentTextEncoding): EluentCollectionIterable => {
    query = query.trim();

    if (query.startsWith('?'))
        query = query.slice(1);

    return query.split('&').values().filter(Boolean).map(entry => {
        const index = entry.indexOf('=');

        return index === -1
            ? [parseQueryText(entry, encoding), '']
            : [
                parseQueryText(entry.slice(0, index), encoding),
                parseQueryText(entry.slice(index + 1), encoding)
            ];
    });
};

export class EluentQuery extends EluentCollection {
    #params: URLSearchParams | undefined;

    applyQueryString(query: string, encoding: EluentTextEncoding, action: EluentCollectionAction) {
        return this.apply(extractQuery(query, encoding), action);
    }    
    addQueryString(query: string, encoding: EluentTextEncoding) {
        return this.apply(extractQuery(query, encoding), 'add');
    }
    setQueryString(query: string, encoding: EluentTextEncoding) {
        return this.apply(extractQuery(query, encoding), 'set');
    }
    replaceQueryString(query: string, encoding: EluentTextEncoding) {
        return this.apply(extractQuery(query, encoding), 'replace');
    }    
    resetQueryString(query: string, encoding: EluentTextEncoding) {
        return this.apply(extractQuery(query, encoding), 'reset');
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

