import { EluentCollection, EluentCollectionType } from "./EluentCollection";

export class EluentHeaders extends EluentCollection {
    #headers: Headers | undefined;

    protected override normalizeKey(key: string): string {
        // Header names have to conform to the HTTP token grammar
        if (!/^[!#$%&'*+\-.^_`|~0-9a-zA-Z]+$/.test(key))
            throw new TypeError('Invalid header name');

        return key.toLowerCase();
    }

    protected override normalizeValue(value: NonNullable<EluentCollectionType>): string {
        const normalized = value.toString().replace(/^[\t\r\n ]+|[\t\r\n ]+$/g, '');

        // Header values must be ByteStrings without NUL, CR or LF characters.
        if (/[\x00\r\n\u0100-\uFFFF]/.test(normalized))
            throw new TypeError('Invalid header value');

        return normalized;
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