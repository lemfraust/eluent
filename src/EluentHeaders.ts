import { EluentCollection, EluentCollectionType } from "./EluentCollection";

export class EluentHeaders extends EluentCollection {
    #headers: Headers | undefined;

    protected override normalizeKey(key: string): string {
        return key.toLowerCase();
    }

    protected override normalizeValue(value: NonNullable<EluentCollectionType>): string {
        return value.toString().replace(/^[\t\r\n ]+|[\t\r\n ]+$/g, "");
    }

    protected override clone(): this {
        return new EluentHeaders() as this;
    }

    toHeaders(): Headers {
        if (!this.#headers) {
            const headers: Headers = new Headers();

            for (const entry of this) {
                headers.append(entry[0], entry[1]);
            }
            this.#headers = headers;
        }

        return new Headers(this.#headers);
    }

    static get empty() { return this.#empty; }; static #empty = new EluentHeaders();
}