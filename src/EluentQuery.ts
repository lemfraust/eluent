import { EluentCollection, EluentCollectionType } from "./EluentCollection";

export class EluentQuery extends EluentCollection {
    #params: URLSearchParams | undefined;

    protected override normalizeKey(key: string): string {
        return key;
    }

    protected override normalizeValue(value: NonNullable<EluentCollectionType>): string {
        return value.toString();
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
}