import type { EluentAction } from "./EluentTypes";

// Kinds
const EluentUrlKinds = ['', '.', 'http', 'https'] as const;

type EluentUrlKind = typeof EluentUrlKinds[number];

const validKinds = new Set(EluentUrlKinds as readonly string[]);


// Types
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

export type EluentUrlInput = 'encoded' | 'text';


export type EluentUrlParam = string | number | boolean | null | undefined;


export type EluentUrlQueryValue = EluentUrlParam | readonly EluentUrlParam[];

export type EluentUrlQueryRecord = Record<string, EluentUrlQueryValue>;

export type EluentUrlQueryList = readonly (readonly [string, EluentUrlQueryValue])[];

export type EluentUrlQuery = EluentUrlQueryList | EluentUrlQueryRecord | URLSearchParams;


// Class
const emptyState: EluentUrlState = Object.freeze({ kind: '', host: '', segments: Object.freeze([]), slash: false });

export class EluentUrl {
    static get empty() { return EluentUrl.#empty; }; static #empty = new EluentUrl();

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

    with(url: string | URL | EluentUrl, parts?: readonly EluentUrlPart[]): EluentUrl {
        if (parts?.length === 0 || url === this)
            return this;

        // Set what to include
        const include: Record<EluentUrlPart, boolean> = { root: !parts, path: !parts, query: !parts };

        if (parts) for (const part of parts) include[part] = true;

        // EluentUrl
        if (url instanceof EluentUrl) {
            const state = url.#state;

            if (include.root && include.path && include.query)
                return url;

            return this.#clone(newstate => {
                if (include.root) {
                    newstate.kind = state.kind;
                    newstate.host = state.host;
                    newstate.port = state.port;
                }

                if (include.path) {
                    newstate.segments = state.segments;
                    newstate.slash = state.slash;
                }

                if (include.query)
                    newstate.params = state.params;
            });
        }
        // Normalize into a URL
        else {
            let kind: string;

            let slash: boolean;

            let urlfixed: URL;

            // string -> URL
            if (typeof url === 'string') {
                const result: EluentUrlRegexGroup | undefined = url.trim().match(EluentUrlRegex)?.groups;

                if (!result)
                    throw new TypeError('Invalid URL');

                const captured = (result.scheme ?? result.relative)?.toLowerCase();

                if (captured === undefined || !validKinds.has(captured))
                    throw new TypeError(`Unsupported URL kind '${captured ?? '//'}'`);

                kind = captured;

                const root = kind.length <= 1
                    ? 'https://placeholder.invalid'
                    : `${kind}://${result.host}`;

                const path = result.path ?? '';
                const query = result.query ?? '';

                slash = path.endsWith('/');

                ensurePath(path);

                urlfixed = new URL(`${root}${path}${query}`);
            }
            // Validate an incoming URL
            else {
                kind = ensureUrlKind(url);

                slash = url.pathname.endsWith('/');

                if (url.username || url.password)
                    throw new TypeError('URL credentials are not supported');

                if (url.hash || url.href.endsWith('#'))
                    throw new TypeError('URL fragments are not supported');

                urlfixed = url;
            }

            const relative = kind.length <= 1;

            return this.#clone(state => {
                if (include.root) {
                    state.kind = kind as EluentUrlKind;
                    state.host = relative ? '' : urlfixed.hostname;
                    state.port = !relative && urlfixed.port !== ''
                        ? Number(urlfixed.port)
                        : undefined;
                }

                if (include.path) {
                    state.segments = parseSegments(extractSegments(urlfixed.pathname), 'encoded');
                    state.slash = slash;
                }

                if (include.query)
                    state.params = extractParams(urlfixed);
            });
        }
    }

    without(parts?: readonly EluentUrlPart[]): EluentUrl {
        return this.with(EluentUrl.empty, parts);
    }

    withRoot(from: string | URL | EluentUrl): EluentUrl {
        return this.with(from, ['root']);
    }

    withSegments(from: URL | EluentUrl | readonly string[], action: EluentAction, input: EluentUrlInput): EluentUrl {
        let segments: readonly string[];

        if (from instanceof URL)
            segments = parseSegments(extractSegments(from.pathname), 'encoded');
        else if (from instanceof EluentUrl)
            segments = from.#state.segments;
        else
            segments = parseSegments(from, input);

        if (action === 'append' && !segments.length)
            return this;

        return this.#clone(state => {
            state.segments = action === 'append'
                ? Object.freeze([...state.segments, ...segments])
                : segments;

            state.slash = false;
        });
    }

    withPath(from: URL | EluentUrl | readonly string[], action: EluentAction, input: EluentUrlInput): EluentUrl {
        return this.withSegments(
            Array.isArray(from) ? extractSegments(from) : from,
            action,
            input
        );
    }

    withSlash(slash: boolean): EluentUrl {
        return this.slash === slash ? this : this.#clone(parts => parts.slash = slash);
    }

    withQuery(from: URL | EluentUrl | EluentUrlQuery, action: EluentAction): EluentUrl {
        let entries: EluentUrlQueryList;

        if (from instanceof URL)
            entries = [...from.searchParams.entries()];
        else if (from instanceof URLSearchParams)
            entries = [...from.entries()];
        else if (from instanceof EluentUrl)
            entries = from.#state.params ? [...from.#state.params.entries()] : [];
        else
            entries = Array.isArray(from) ? from : Object.entries(from);

        const params = new URLSearchParams(this.#state.params);

        const replacedKeys = new Set<string>();

        for (const [name, value] of entries) {
            const values = Array.isArray(value) ? value : [value];

            for (const item of values) {
                // No-op
                if (item === undefined) {
                    continue;
                }
                // Delete param
                else if (item === null) {
                    params.delete(name);
                    replacedKeys.add(name);
                }
                // Replace param (if not encounterd before)
                else if (action === 'replace' && !replacedKeys.has(name)) {
                    params.set(name, String(item));
                    replacedKeys.add(name);
                }
                // Append Param
                else {
                    params.append(name, String(item));
                }
            }
        }

        return this.#clone(state => state.params = params);
    }
};


/* Util */

// See regex.ts to modify
// scheme - ex: http
// host - ex: www.google.com
// relative - '' | '.'
// path - ex: '/a/b'
// query - ?a=b
const EluentUrlRegex = /^(?:(?:(?:(?:(?<scheme>[a-zA-Z][a-zA-Z0-9+.-]*):)?\/\/(?<host>[^/?#@\\\s\x00-\x1f\x7f]+))|(?!\/\/)(?<relative>\.?))(?<path>\/[^?#\\]*)?(?<query>\?[^#]*)?)$/i;

type EluentUrlRegexGroup = { scheme?: string, host?: string; relative?: string, path?: string, query?: string; };

const ensureUrlKind = (url: URL): EluentUrlKind => {
    const kind = url.protocol.slice(0, -1);

    if (!validKinds.has(kind))
        throw new TypeError(`Unsupported URL kind '${kind}'`);

    return kind as EluentUrlKind;
};

const ensurePath = (path: string): void => {
    if (/[\\\x00-\x1f\x7f]/.test(path))
        throw new TypeError('Invalid path characters');

    if (/(?:^|\/)(?:\.|%2e){1,2}(?=\/|$)/i.test(path))
        throw new TypeError('Path navigation is not supported');
};

const extractSegments = (path: string | readonly string[]) =>
    (typeof path === 'string' ? path.split('/') : path.flatMap(segment => segment.split('/')));

const parseSegments = (segments: readonly string[], input: EluentUrlInput): readonly string[] => {
    segments = segments.map(segment => {
        if (input === 'encoded')
            segment = decodeURIComponent(segment);

        segment = segment.trim();

        if (segment) {
            if (segment === '.' || segment === '..')
                throw new TypeError('Path navigation is not supported');

            if (!segment.isWellFormed())
                throw new TypeError('Invalid segment Unicode');
        }

        return segment;
    }).filter(Boolean);

    return segments.length ? Object.freeze(segments) : emptyState.segments;
};

const extractParams = (url: URL): URLSearchParams | undefined =>
    url.search !== '' || url.href.split('#', 1)[0].endsWith('?')
        ? new URLSearchParams(url.searchParams)
        : undefined;

