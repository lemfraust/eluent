import { EluentCollectionAction, EluentCollectionActionInput } from './EluentCollection';
import { EluentQuery } from './EluentQuery';
import { EluentTextType, parseText } from './EluentText';

// Kinds
const EluentUrlKinds = ['', '.', 'http', 'https'] as const;

type EluentUrlKind = typeof EluentUrlKinds[number];

const validKinds = new Set(EluentUrlKinds as readonly string[]);


// Types
export type EluentUrlState = {
    kind: EluentUrlKind;
    host: string;
    port?: number;
    segments: readonly string[];
    slash: boolean;
    query?: EluentQuery;
};

type EluentUrlCache = {
    root?: string;
    path?: string;
    address?: string;
    href?: string;
};

export type EluentUrlPart = 'root' | 'path' | 'query';

export type EluentUrlPartSelection = readonly EluentUrlPart[] | boolean;

export type EluentPathAction = 'add' | 'reset';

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
    get query() {
        return this.#state.query;
    }

    get querystring() {
        return this.#state.query?.toQueryString();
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
    with(url: string, parts: EluentUrlPartSelection, input: EluentTextType): EluentUrl;
    with(url: string | URL | EluentUrl, parts: EluentUrlPartSelection, input?: EluentTextType): EluentUrl {
        return this.#with(url, parts, input);
    }

    without(parts: EluentUrlPartSelection): EluentUrl {
        return this.#with(EluentUrl.empty, parts);
    }

    withRoot(from: URL | EluentUrl): EluentUrl;
    withRoot(from: string, input: EluentTextType): EluentUrl;
    withRoot(from: string | URL | EluentUrl, input?: EluentTextType): EluentUrl {
        return this.#with(from, ['root'], input);
    }

    #with(url: string | URL | EluentUrl, parts: EluentUrlPartSelection, input?: EluentTextType): EluentUrl {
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
                    newstate.query = state.query;
            });
        }

        else {
            let kind: EluentUrlState['kind'];
            let host: EluentUrlState['host'] = '';
            let port: EluentUrlState['port'];
            let segments: EluentUrlState['segments'];
            let slash: EluentUrlState['slash'];
            let query: EluentUrlState['query'];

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
                query = url.search || url.href.endsWith('?')
                    ? EluentQuery.empty.add(url.searchParams)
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

                query = result.query !== undefined
                    ? EluentQuery.empty.addQueryString(result.query, input!)
                    : undefined;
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
                    state.query = query;
            });
        }
    }

    withPath(from: URL | EluentUrl, action: EluentPathAction): EluentUrl;
    withPath(from: readonly string[], input: EluentTextType, action: EluentPathAction): EluentUrl;
    withPath(from: URL | EluentUrl | readonly string[], inputOrAction: EluentTextType | EluentPathAction, actionArg?: EluentPathAction): EluentUrl {
        const input = Array.isArray(from) ? inputOrAction as EluentTextType : undefined;
        const action = Array.isArray(from) ? actionArg! : inputOrAction as EluentPathAction;

        return this.#withSegments(Array.isArray(from) ? extractSegments(from) : from, input, action);
    }

    withSegments(from: URL | EluentUrl, action: EluentPathAction): EluentUrl;
    withSegments(from: readonly string[], input: EluentTextType, action: EluentPathAction): EluentUrl;
    withSegments(from: URL | EluentUrl | readonly string[], inputOrAction: EluentTextType | EluentPathAction, actionArg?: EluentPathAction): EluentUrl {
        const input = Array.isArray(from) ? inputOrAction as EluentTextType : undefined;
        const action = Array.isArray(from) ? actionArg! : inputOrAction as EluentPathAction;

        return this.#withSegments(from, input, action);
    }

    #withSegments(from: URL | EluentUrl | readonly string[], input: EluentTextType | undefined, action: EluentPathAction): EluentUrl {
        let segments: readonly string[];

        if (from instanceof URL)
            segments = parseSegments(extractSegments(from.pathname), 'encoded');
        else if (from instanceof EluentUrl)
            segments = from.#state.segments;
        else
            segments = parseSegments(from, input!);

        if (action === 'add' && !segments.length)
            return this;

        return this.#clone(state => {
            state.segments = Object.freeze(action === 'reset' ? [...segments] : [...state.segments, ...segments]);

            state.slash = false;
        });
    }

    withSlash(slash: boolean): EluentUrl {
        return this.slash === slash ? this : this.#clone(parts => parts.slash = slash);
    }

    withQuery(from: URL | EluentUrl | EluentQuery | EluentCollectionActionInput,
        action?: EluentCollectionAction): EluentUrl;
    withQuery(from: string, input: EluentTextType,
        action?: EluentCollectionAction): EluentUrl;
    withQuery(from: URL | EluentUrl | EluentQuery | EluentCollectionActionInput | string,
        inputOrAction?: EluentTextType | EluentCollectionAction,
        actionArg?: EluentCollectionAction): EluentUrl {
        const action = (typeof from === 'string' ? actionArg : inputOrAction as EluentCollectionAction) ?? 'reset';

        let query = this.#state.query ?? EluentQuery.empty;

        if (typeof from === 'string')
            query = query.applyQueryString(from, inputOrAction as EluentTextType, action);
        else if (from instanceof URL)
            query = query.apply(from.searchParams, action);
        else if (from instanceof EluentUrl)
            query = query.apply(from.#state.query ?? EluentQuery.empty, action);
        else if (from instanceof EluentQuery && action === 'reset')
            query = from;
        else
            query = query.apply(from, action);

        return this.#clone(state => state.query = query);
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



const ensureUrlKind = (url: URL): EluentUrlKind => {
    const kind = url.protocol.slice(0, -1);

    if (!validKinds.has(kind))
        throw new TypeError(`Unsupported URL kind '${kind}'`);

    return kind as EluentUrlKind;
};

const extractSegments = (path: string | readonly string[]) =>
    (typeof path === 'string' ? path.split('/') : path.flatMap(segment => segment.split('/')));

const parseSegments = (segments: readonly string[], input: EluentTextType): readonly string[] => {
    segments = segments.map(segment => {
        segment = parseText(segment, input);

        if (segment === '.' || segment === '..')
            throw new TypeError('Path navigation is not supported');

        if (/[\x00-\x1f\x7f]/.test(segment))
            throw new TypeError('Invalid segment control character');

        return segment;
    }).filter(Boolean);

    return segments.length ? Object.freeze(segments) : emptyState.segments;
};
