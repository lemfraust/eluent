const EluentUrlKinds = ['', '.', 'http', 'https'] as const;

type EluentUrlKind = typeof EluentUrlKinds[number];

const validKinds = new Set(EluentUrlKinds as readonly string[]);


type EluentUrlState = {
    kind: EluentUrlKind;
    host: string;
    port?: number;
    segments: readonly string[];
    slash: boolean;
    params?: URLSearchParams;
};

type EluentUrlCache = {
    root?: string;
    path?: string;
    query?: string;
    address?: string;
    href?: string;
};

export type EluentUrlPart = 'root' | 'path' | 'query';

export type EluentUrlAction = 'append' | 'replace';

export type EluentUrlInput = 'encoded' | 'text';


export type EluentUrlParam = string | number | boolean | null | undefined;


export type EluentUrlQueryValue = EluentUrlParam | readonly EluentUrlParam[];

export type EluentUrlQueryRecord = Record<string, EluentUrlQueryValue>;

export type EluentUrlQueryList = readonly (readonly [string, EluentUrlParam])[];

export type EluentUrlQuery = EluentUrlQueryList | EluentUrlQueryRecord | URLSearchParams;


// See regex.ts to modify
// scheme - ex: http
// host - ex: www.google.com
// relative - '' | '.'
// path - ex: '/a/b'
// query - ?a=b
const EluentUrlRegex = /^(?:(?:(?:(?:(?<scheme>[a-zA-Z][a-zA-Z0-9+.-]*):)?\/\/(?<host>[^/?#@\\\s\x00-\x1f\x7f]+))|(?!\/\/)(?<relative>\.?))(?<path>\/[^?#\\]*)?(?<query>\?[^#]*)?)$/i;

type EluentUrlRegexGroup = { scheme?: string, host?: string; relative?: string, path?: string, query?: string; };


const emptyState: EluentUrlState = Object.freeze({ kind: '', host: '', segments: Object.freeze([]), slash: false });

// Util
const extractSegments = (segments: string | readonly string[]) =>
    (typeof segments === 'string' ? segments.split('/') : segments.flatMap(segment => segment.split('/'))).filter(Boolean);

const validatePath = (path: string): void => {
    if (/[\\\x00-\x1f\x7f]/.test(path))
        throw new TypeError('Invalid path characters');

    if (/(?:^|\/)(?:\.|%2e){1,2}(?=\/|$)/i.test(path))
        throw new TypeError('Path navigation is not supported');
};

const parseSegments = (path: string | readonly string[], input: EluentUrlInput): readonly string[] => {

    const segments = extractSegments(path).map(segment => {
        if (input === 'encoded')
            segment = decodeURIComponent(segment);

        if (segment === '.' || segment === '..')
            throw new TypeError('Path navigation is not supported');

        return segment;
    });

    return segments.length
        ? Object.freeze(segments)
        : emptyState.segments;
};

const extractParams = (url: URL): URLSearchParams | undefined =>
    url.search !== '' || url.href.split('#', 1)[0].endsWith('?')
        ? new URLSearchParams(url.searchParams)
        : undefined;

export class EluentUrl {
    #state: EluentUrlState = emptyState;

    #cache: EluentUrlCache = {};

    // root
    get kind() { return this.#state.kind; }

    get host() { return this.#state.host; }

    get port() { return this.#state.port; }

    get root() {
        return this.#cache.root ??= this.absolute
            ? `${this.kind}://${this.host}${this.port !== undefined ? `:${this.port}` : ''}`
            : this.kind;
    }

    get absolute() { return this.#state.kind.length > 1; }

    // path
    get segments() { return this.#state.segments; }

    get slash() { return this.#state.slash; }

    get path() {
        return this.#cache.path ??= (this.segments.length ? '/' + this.segments.map(encodeURIComponent).join('/') : '') + (this.slash ? '/' : '');
    }

    // query
    get params() {
        return this.#state.params !== undefined
            ? new URLSearchParams(this.#state.params)
            : undefined;
    }

    get query() {
        return this.#state.params !== undefined
            ? this.#cache.query ??= this.#state.params.toString()
            : undefined;
    }

    // address
    get address() { return this.#cache.address ??= this.root + this.path; }

    // href
    get href() {
        const query = this.query;
        return this.#cache.href ??= this.address + (query !== undefined ? '?' + query : '');
    }

    toString() { return this.href; }


    #clone(alter: (state: EluentUrlState) => void): EluentUrl {
        const url = new EluentUrl();

        url.#state = { ...this.#state };

        alter(url.#state);

        url.#state = Object.freeze(url.#state);

        return url;
    }

    static get empty() { return EluentUrl.#empty; }; static #empty = new EluentUrl();

    static from(
        source: string | URL | EluentUrl,
        parts?: readonly EluentUrlPart[],
        onto: EluentUrl = EluentUrl.empty
    ): EluentUrl {
        if (parts?.length === 0 || source === onto)
            return onto;

        // Set what to include
        const include: Record<EluentUrlPart, boolean> = { root: !parts, path: !parts, query: !parts };

        if (parts) for (const part of parts) include[part] = true;

        // EluentUrl
        if (source instanceof EluentUrl) {
            const state = source.#state;

            if (include.root && include.path && include.query && state.slash === onto.#state.slash)
                return source;

            return onto.#clone(newstate => {
                if (include.root) {
                    newstate.kind = state.kind;
                    newstate.host = state.host;
                    newstate.port = state.port;
                }

                if (include.path)
                    newstate.segments = state.segments;

                if (include.query)
                    newstate.params = state.params;
            });
        }

        let kind: string;

        // string -> URL
        if (typeof source === 'string') {
            const result: EluentUrlRegexGroup | undefined = source.match(EluentUrlRegex)?.groups;

            if (!result)
                throw new TypeError('Invalid URL');

            const captured =
                (result.scheme ?? result.relative)?.toLowerCase();

            if (captured === undefined || !validKinds.has(captured))
                throw new TypeError(
                    `Unsupported URL kind '${captured ?? '//'}'`
                );

            kind = captured;

            const root = kind.length <= 1
                ? 'https://placeholder.invalid'
                : `${kind}://${result.host}`;

            const path = result.path ?? '';
            const query = result.query ?? '';

            validatePath(path);

            source = new URL(`${root}${path}${query}`);
        }
        // Validate an incoming URL
        else {
            kind = source.protocol.slice(0, -1);

            if (!validKinds.has(kind))
                throw new TypeError(`Unsupported URL kind '${kind}'`);

            if (source.username || source.password)
                throw new TypeError('URL credentials are not supported');

            if (source.hash || source.href.endsWith('#'))
                throw new TypeError('URL fragments are not supported');
        }

        const relative = kind.length <= 1;

        return onto.#clone(state => {
            if (include.root) {
                state.kind = kind as EluentUrlKind;
                state.host = relative ? '' : source.hostname;
                state.port = !relative && source.port !== ''
                    ? Number(source.port)
                    : undefined;
            }

            if (include.path)
                state.segments = parseSegments(source.pathname, 'encoded');

            if (include.query)
                state.params = extractParams(source);
        });
    }

    static root(from: string | URL | EluentUrl, onto: EluentUrl = EluentUrl.empty): EluentUrl { return EluentUrl.from(from, ['root'], onto); }

    static path(
        from: URL | EluentUrl | readonly string[],
        action: EluentUrlAction,
        input: EluentUrlInput,
        onto: EluentUrl = EluentUrl.empty
    ): EluentUrl {

        let segments: readonly string[];

        if (from instanceof EluentUrl) {
            segments = from.#state.segments;
        }
        else if (from instanceof URL) {
            const kind = from.protocol.slice(0, -1);

            if (!validKinds.has(kind))
                throw new TypeError(`Unsupported URL kind '${kind}'`);

            segments = parseSegments(from.pathname, 'encoded');
        }
        else {
            segments = parseSegments(from, input);
        }

        if (action === 'append' && !segments.length)
            return onto;

        return onto.#clone(state => {
            state.segments = action === 'append'
                ? Object.freeze([...state.segments, ...segments])
                : segments;
        });
    }

    static query(from: URL | EluentUrl | EluentUrlQuery, action: EluentUrlAction, onto: EluentUrl = EluentUrl.empty): EluentUrl {
        let params: URLSearchParams | undefined;

        if (from instanceof URL) {
            const kind = from.protocol.slice(0, -1);

            if (!validKinds.has(kind))
                throw new TypeError(`Unsupported URL kind '${kind}'`);

            params = extractParams(from);
        }
        else if (from instanceof EluentUrl)
            params = from.#state.params;
        else if (from instanceof URLSearchParams)
            params = new URLSearchParams(from);
        else {
            params = new URLSearchParams(action === 'append' ? onto.#state.params : undefined);

            const entries = Array.isArray(from) ? from : Object.entries(from);

            let changed = false;

            for (const [name, value] of entries) {
                const values = Array.isArray(value) ? value : [value];

                for (const item of values) {
                    if (item === undefined)
                        continue;

                    if (item === null) {
                        if (params.has(name)) {
                            params.delete(name);
                            changed = true;
                        }
                    }
                    else {
                        params.append(name, String(item));
                        changed = true;
                    }
                }
            }

            if (action === 'append' && !changed && (onto.#state.params !== undefined || entries.length > 0))
                return onto;

            return onto.#clone(state => state.params = params);

        }

        if (action === 'append') {
            if (params === undefined)
                return onto;

            if (onto.#state.params !== undefined) {
                if (!params.size)
                    return onto;

                const combined = new URLSearchParams(onto.#state.params);

                params.forEach((value, name) => combined.append(name, value));

                params = combined;
            }
        }

        if (params === onto.#state.params)
            return onto;

        return onto.#clone(state => state.params = params);
    }

    static slash(slash: boolean, onto: EluentUrl): EluentUrl {
        return onto.slash === slash ? onto : onto.#clone(parts => parts.slash = slash);
    }

    static reset(parts?: readonly EluentUrlPart[], onto: EluentUrl = EluentUrl.empty): EluentUrl {
        return EluentUrl.from(EluentUrl.empty, parts, onto);
    }
};
