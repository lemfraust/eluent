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

export type EluentUrlPartSelection = readonly EluentUrlPart[] | boolean;


export type EluentUrlInput = 'encoded' | 'text';


export type EluentUrlParam = string | number | boolean | null | undefined;


export type EluentUrlQueryValue = EluentUrlParam | readonly EluentUrlParam[];

export type EluentUrlQueryRecord = Record<string, EluentUrlQueryValue>;

export type EluentUrlQueryIterable = Iterable<readonly [string, EluentUrlQueryValue]>;

export type EluentUrlQuery = EluentUrlQueryIterable | EluentUrlQueryRecord;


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


    with(url: URL | EluentUrl, parts: EluentUrlPartSelection): EluentUrl;
    with(url: string, parts: EluentUrlPartSelection, input: EluentUrlInput): EluentUrl;
    with(url: string | URL | EluentUrl, parts: EluentUrlPartSelection, input?: EluentUrlInput): EluentUrl {
        return this.#with(url, parts, input);
    }

    without(parts: EluentUrlPartSelection): EluentUrl {
        return this.#with(EluentUrl.empty, parts);
    }

    withRoot(from: URL | EluentUrl): EluentUrl;
    withRoot(from: string, input: EluentUrlInput): EluentUrl;
    withRoot(from: string | URL | EluentUrl, input?: EluentUrlInput): EluentUrl {
        return this.#with(from, ['root'], input);
    }

    #with(url: string | URL | EluentUrl, parts: EluentUrlPartSelection, input?: EluentUrlInput): EluentUrl {
        if (url === this || parts === false || (parts !== true && !parts.length))
            return this;

        // Set what to include
        const include: Record<EluentUrlPart, boolean> = {
            root: parts === true || parts.includes('root'),
            path: parts === true || parts.includes('path'),
            query: parts === true || parts.includes('query'),
        };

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

        else {
            let kind: EluentUrlState['kind'];
            let host: EluentUrlState['host'] = '';
            let port: EluentUrlState['port'];
            let segments: EluentUrlState['segments'];
            let slash: EluentUrlState['slash'];
            let params: EluentUrlState['params'];

            // URL
            if (url instanceof URL) {
                if (url.username || url.password)
                    throw new TypeError('URL credentials are not supported');

                if (url.hash || url.href.endsWith('#'))
                    throw new TypeError('URL fragments are not supported');

                kind = ensureUrlKind(url);
                host = url.hostname;
                port = url.port ? Number(url.port) : undefined;
                segments = parseSegments(extractSegments(url.pathname), 'encoded');
                slash = url.pathname.endsWith('/');
                params = url.search || url.href.endsWith('?')
                    ? new URLSearchParams(url.searchParams)
                    : undefined;
            }
            // string 
            else {
                const result: EluentUrlRegexGroup | undefined = url.trim().match(EluentUrlRegex)?.groups;

                if (!result)
                    throw new TypeError('Invalid URL');

                const prefix = (result.scheme ?? result.relative)?.toLowerCase();

                if (prefix === undefined || !validKinds.has(prefix))
                    throw new TypeError(`Unsupported URL kind '${prefix ?? '//'}'`);

                kind = prefix as EluentUrlKind;

                if (kind.length > 1) {
                    const urlfixed = new URL(`${prefix}://${result.host}`);

                    host = urlfixed.hostname;
                    port = urlfixed.port ? Number(urlfixed.port) : undefined;
                }

                const path = result.path ?? '';
                segments = parseSegments(extractSegments(path), input!);
                slash = path.endsWith('/');

                params = result.query === undefined
                    ? undefined
                    : applyQuery(new URLSearchParams(), extractQuery(result.query), 'append', input!);
            }

            return this.#clone(state => {
                if (include.root) {
                    state.kind = kind;
                    state.host = host;
                    state.port = port;
                }

                if (include.path) {
                    state.segments = segments;
                    state.slash = slash;
                }

                if (include.query)
                    state.params = params;
            });
        }
    }

    withPath(from: URL | EluentUrl, action: EluentAction): EluentUrl;
    withPath(from: readonly string[], action: EluentAction, input: EluentUrlInput): EluentUrl;
    withPath(from: URL | EluentUrl | readonly string[], action: EluentAction, input?: EluentUrlInput): EluentUrl {
        return this.#withSegments(Array.isArray(from) ? extractSegments(from) : from, action, input);
    }

    withSegments(from: URL | EluentUrl, action: EluentAction): EluentUrl;
    withSegments(from: readonly string[], action: EluentAction, input: EluentUrlInput): EluentUrl;
    withSegments(from: URL | EluentUrl | readonly string[], action: EluentAction, input?: EluentUrlInput): EluentUrl {
        return this.#withSegments(from, action, input);
    }

    #withSegments(from: URL | EluentUrl | readonly string[], action: EluentAction, input?: EluentUrlInput): EluentUrl {
        let segments: readonly string[];

        if (from instanceof URL)
            segments = parseSegments(extractSegments(from.pathname), 'encoded');
        else if (from instanceof EluentUrl)
            segments = from.#state.segments;
        else
            segments = parseSegments(from, input!);

        if (action === 'append' && !segments.length)
            return this;

        return this.#clone(state => {
            state.segments = action === 'append'
                ? Object.freeze([...state.segments, ...segments])
                : segments;

            state.slash = false;
        });
    }

    withSlash(slash: boolean): EluentUrl {
        return this.slash === slash ? this : this.#clone(parts => parts.slash = slash);
    }

    withQuery(from: URL | EluentUrl | URLSearchParams, action: EluentAction): EluentUrl;
    withQuery(from: string | EluentUrlQuery, action: EluentAction, input: EluentUrlInput): EluentUrl;
    withQuery(from: URL | EluentUrl | URLSearchParams | string | EluentUrlQuery, action: EluentAction, input?: EluentUrlInput): EluentUrl {
        let entries: EluentUrlQueryIterable;

        if (from instanceof URL)
            entries = from.searchParams.entries();
        else if (from instanceof URLSearchParams)
            entries = from.entries(), input = 'text';
        else if (from instanceof EluentUrl)
            entries = from.#state.params ? from.#state.params.entries() : [];
        else if (typeof from === 'string')
            entries = extractQuery(from);
        else
            entries = Symbol.iterator in from ? from : Object.entries(from);

        const params = applyQuery(new URLSearchParams(this.#state.params), entries, action, input ?? 'text');

        return this.#clone(state => state.params = params);
    }
};


/* Util */

// scheme - ex: http
// host - ex: www.google.com:443
// relative - '' | '.'
// path - ex: '/a/b'
// query - ?a=b
const EluentUrlRegex = /^(?:(?:(?:(?:(?<scheme>[a-zA-Z][a-zA-Z0-9+.-]*):)?\/\/(?<host>[^/?#@\\\s\x00-\x1f\x7f]+))|(?!\/\/)(?<relative>\.?))(?<path>\/[^?#]*)?(?<query>\?[^#]*)?)$/i;

type EluentUrlRegexGroup = { scheme?: string, host?: string; relative?: string, path?: string, query?: string; };

const parseText = (text: string, input: EluentUrlInput): string => {
    if (input === 'encoded')
        text = decodeURIComponent(text);

    if (!text.isWellFormed())
        throw new TypeError('Invalid Unicode');

    return text;
};

const ensureUrlKind = (url: URL): EluentUrlKind => {
    const kind = url.protocol.slice(0, -1);

    if (!validKinds.has(kind))
        throw new TypeError(`Unsupported URL kind '${kind}'`);

    return kind as EluentUrlKind;
};

const extractSegments = (path: string | readonly string[]) =>
    (typeof path === 'string' ? path.split('/') : path.flatMap(segment => segment.split('/')));

const parseSegments = (segments: readonly string[], input: EluentUrlInput): readonly string[] => {
    segments = segments.map(segment => {
        segment = parseText(segment, input).trim();

        if (segment === '.' || segment === '..')
            throw new TypeError('Path navigation is not supported');

        if (/[\x00-\x1f\x7f]/.test(segment))
            throw new TypeError('Invalid segment control character');

        return segment;
    }).filter(Boolean);

    return segments.length ? Object.freeze(segments) : emptyState.segments;
};

const extractQuery = (query: string): EluentUrlQueryIterable => {
    query = query.trim();

    if (query.startsWith('?'))
        query = query.slice(1);

    return query.split('&').values().filter(Boolean).map(entry => {
        const index = entry.indexOf('=');

        return index === -1
            ? [entry, '']
            : [entry.slice(0, index), entry.slice(index + 1)];
    });
};

const parseQueryText = (text: string, input: EluentUrlInput): string =>
    parseText(input === 'encoded' ? text.replace(/\+/g, ' ') : text, input);

const applyQuery = (params: URLSearchParams, entries: EluentUrlQueryIterable, action: EluentAction, input: EluentUrlInput): URLSearchParams => {
    const replacedKeys = action === 'replace' ? new Set<string>() : undefined;

    for (const [key, value] of entries) {
        const name = parseQueryText(key, input);
        const values = Array.isArray(value) ? value : [value];

        for (const item of values) {
            // No-Op
            if (item === undefined)
                continue;

            // Delete Key
            if (item === null) {
                params.delete(name);
                replacedKeys?.add(name);
            }
            else {
                const text = parseQueryText(String(item), input);

                // Replace Key if never seen before 
                if (replacedKeys && !replacedKeys.has(name)) {
                    params.set(name, text);
                    replacedKeys.add(name);
                }
                // Append Key
                else
                    params.append(name, text);
            }
        }
    }

    return params;
};