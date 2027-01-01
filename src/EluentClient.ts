import type { EluentRequestBody, EluentResponseBody } from "./EluentBody";
import type { EluentCollectionActionInput, EluentCollectionActionValue } from "./EluentCollection";
import { EluentHeaders } from "./EluentHeaders";
import { EluentQuery } from "./EluentQuery";
import type { EluentTextEncoding } from "./EluentText";
import { EluentUrl, type EluentUrlPartSelection, } from "./EluentUrl";


export type EluentStatusWildcard = 'x';

export type EluentStatusClass = '2' | '3' | '4' | '5' | EluentStatusWildcard;

export type EluentStatusPattern = `${EluentStatusClass}${EluentStatusWildcard}${EluentStatusWildcard}`;

export type EluentStatus = number | EluentStatusPattern | (string & {});


export type EluentResolver<Context, Result> = (context: Context) => Result;

export type EluentFetcher = (url: string, init: RequestInit) => Promise<Response>;

export type EluentHandler<Name extends string | null = string, On = any, Context = any, Result = unknown> = {
    name: Name;
    on: On;
    resolver: EluentResolver<Context, Result>;
};

export type EluentHandlerResult<Handler extends EluentHandler | null> =
    Handler extends EluentHandler<infer Name, infer On, infer _Context, infer Data> ?
    {
        name: Name;
        handler: Handler;
        status: number | (On extends false ? undefined : never);
        headers: Headers | (On extends false ? undefined : never);
        body: EluentResponseBody | (On extends false ? undefined : never);
        data: Awaited<Data>;
    } : {
        name: null;
        handler: null;
        status: number;
        headers: Headers;
        body: EluentResponseBody;
        data: undefined;
    };

export type EluentErrorOrigin =
    | { type: 'body'; value: EluentRequestBody | undefined; }
    | { type: 'fetch'; value: RequestInit; }
    | { type: 'handler'; value: EluentResponseHandler | EluentThrowHandler; }
    | { type: 'fallback'; value: EluentFallbackHandler | EluentThrowHandler | null; };

export type EluentResult<Handlers extends readonly EluentHandler[], Fallback extends EluentHandler | null> =
    | EluentHandlerResult<Handlers[number]>
    | EluentHandlerResult<Fallback>;


export type EluentResponseContext = {
    status: number;
    headers: Headers;
    body: EluentResponseBody;
};

export type EluentExceptionContext = {
    status: number | undefined;
    headers: Headers | undefined;
    body: EluentResponseBody | undefined;
    origin: EluentErrorOrigin;
    error: unknown;
};



export type EluentResponseResolver<Result> = EluentResolver<EluentResponseContext, Result>;

export type EluentExceptionResolver<Result> = EluentResolver<EluentExceptionContext, Result>;

export type EluentThrower = EluentResolver<EluentResponseContext, never | Promise<never>>;

const defaultEluentThrower: EluentThrower = ((context: EluentResponseContext) => { throw new EluentResponseError(context); });


export type EluentResponseHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, EluentStatus | readonly EluentStatus[], EluentResponseContext, Result>;

export type EluentFallbackHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, true, EluentResponseContext, Result>;

export type EluentExceptionHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, false, EluentExceptionContext, Result>;

export type EluentThrowHandler =
    EluentHandler<null, EluentStatus | readonly EluentStatus[] | true, EluentResponseContext, never | Promise<never>>;


export class EluentResponseError extends Error {
    #context: EluentResponseContext;

    constructor(context: EluentResponseContext, message?: string, options?: ErrorOptions) {
        super(message ?? `HTTP ${context.status}`, options);
        this.#context = context;
        this.name = 'EluentResponseError';
    }

    get context() { return this.#context; }
}

type EluentOptimizedHandler = { is: (status: number) => boolean, handler: EluentResponseHandler | EluentThrowHandler; };

const optimizeHandler = (handler: EluentResponseHandler<string> | EluentThrowHandler): EluentOptimizedHandler => {
    const on = Array.isArray(handler.on)
        ? [...handler.on]
        : [handler.on];

    // KEEPING IT BORING REGEX FOR NOW
    const patterns = on.map((status) =>
        String(status)
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/x/gi, '\\d'),
    );

    const regex = new RegExp(`^(?:${patterns.join('|')})$`);

    return {
        is: (status) => regex.test(String(status)),
        handler: handler,
    };
};

export type EluentMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';



export type EluentExecuteArgs<Method extends EluentMethod> =
    [Method] extends [never]
    ? never
    : Method extends 'GET' | 'HEAD'
    ? [signal?: AbortSignal]
    : [body?: EluentRequestBody, signal?: AbortSignal];

type EluentState = {
    url: EluentUrl;
    method?: EluentMethod;
    fetcher?: EluentFetcher;
    headers: EluentHeaders;
    handlers: readonly EluentOptimizedHandler[];
    fallback?: EluentFallbackHandler | EluentThrowHandler;
    catcher?: EluentExceptionHandler;
} & Pick<RequestInit,
    'cache' | 'credentials' | 'integrity' |
    'keepalive' | 'mode' | 'priority' |
    'redirect' | 'referrer' | 'referrerPolicy'
>;

// Class
const emptyState: EluentState = Object.freeze({
    url: EluentUrl.empty,
    headers: EluentHeaders.empty,
    handlers: Object.freeze([])
});

export class EluentClient<
    On extends readonly EluentResponseHandler[] = [],
    Else extends EluentFallbackHandler | null = null,
    Catch extends EluentExceptionHandler = never,
    Method extends EluentMethod = never,
> {
    #state: EluentState = emptyState;

    static #empty = new EluentClient(); static get empty(): EluentClient { return EluentClient.#empty; }

    #clone<
        NewHandlers extends readonly EluentResponseHandler[] = On,
        NewFallback extends EluentFallbackHandler | null = Else,
        NewCatcher extends EluentExceptionHandler = Catch
    >(alter: (state: EluentState) => void) {
        const result = new EluentClient<NewHandlers, NewFallback, NewCatcher>();

        result.#state = { ...this.#state };

        alter(result.#state);

        Object.freeze(result.#state);

        return result;
    }

    get url() { return this.#state.url; }


    // URL SETTERS
    to(url: (url: EluentUrl) => EluentUrl): EluentClient<On, Else, Catch, Method>;
    to(url: URL | EluentUrl, parts?: EluentUrlPartSelection): EluentClient<On, Else, Catch, Method>;
    to(url: string, parts?: EluentUrlPartSelection, input?: EluentTextEncoding): EluentClient<On, Else, Catch, Method>;
    to(url: string | URL | EluentUrl | ((url: EluentUrl) => EluentUrl), parts?: EluentUrlPartSelection, input?: EluentTextEncoding): EluentClient<On, Else, Catch, Method> {
        parts ??= true;
        input ??= 'encoded';
        return this.#clone(state => state.url = typeof url === 'function'
            ? url(state.url)
            : typeof url === 'string'
                ? state.url.with(url, parts, input)
                : state.url.with(url, parts));
    }

    root(url: string, input?: EluentTextEncoding): EluentClient<On, Else, Catch, Method>;
    root(url: URL | EluentUrl): EluentClient<On, Else, Catch, Method>;
    root(url: string | URL | EluentUrl, input?: EluentTextEncoding): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.url = typeof url === 'string' ? state.url.withRoot(url, input ?? 'encoded') : state.url.withRoot(url));
    }

    path(values: string | readonly string[], encoding: EluentTextEncoding = 'plain'): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.url = state.url.withPath(Array.isArray(values) ? values : [values], encoding, 'path', 'add'));
    };

    segments(values: string | readonly string[], encoding: EluentTextEncoding = 'plain'): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.url = state.url.withPath(Array.isArray(values) ? values : [values], encoding, 'segments', 'add'));
    }

    slash(value: boolean = true): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.url = state.url.withSlash(value));
    }

    param(key: string, value: EluentCollectionActionValue): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.url = state.url.withQuery({ [key]: value }, 'replace'));
    }

    params(from: (query: EluentQuery) => EluentQuery): EluentClient<On, Else, Catch, Method>;
    params(from: EluentCollectionActionInput): EluentClient<On, Else, Catch, Method>;
    params(from: EluentCollectionActionInput | ((query: EluentQuery) => EluentQuery)): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.url =
            typeof from === 'function'
                ? state.url.withQuery(from(state.url.query ?? EluentQuery.empty), 'reset')
                : state.url.withQuery(from, 'replace'));
    };

    fetcher(value: EluentFetcher): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.fetcher = value);
    }


    cache(value: RequestInit['cache']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => { state.cache = value; });
    };

    credentials(value: RequestInit['credentials']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => { state.credentials = value; });
    };

    header(name: string, value: EluentCollectionActionValue): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.headers = state.headers.replace(name, value));
    };

    headers(from: (headers: EluentHeaders) => EluentHeaders): EluentClient<On, Else, Catch, Method>;
    headers(from: EluentCollectionActionInput): EluentClient<On, Else, Catch, Method>;
    headers(from: EluentCollectionActionInput | ((headers: EluentHeaders) => EluentHeaders)): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.headers =
            typeof from === 'function'
                ? from(state.headers)
                : state.headers.replace(from));
    };

    integrity(value: RequestInit['integrity']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.integrity = value);
    };

    keepalive(value: RequestInit['keepalive']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.keepalive = value);
    };

    mode(value: RequestInit['mode']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.mode = value);
    };

    priority(value: RequestInit['priority']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.priority = value);
    };

    redirect(value: RequestInit['redirect']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.redirect = value);
    };

    referrer(value: RequestInit['referrer']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.referrer = value);
    };

    referrerPolicy(value: RequestInit['referrerPolicy']): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.referrerPolicy = value);
    };

    on<const Name extends string, const Data>(
        handler: EluentResponseHandler<Name, Data>,
    ): EluentClient<[...On, EluentResponseHandler<Name, Data>], Else, Catch, Method>;
    on<const Name extends string, const Data>(
        name: Name,
        on: EluentStatus | readonly EluentStatus[],
        resolver: EluentResponseResolver<Data>
    ): EluentClient<[...On, EluentResponseHandler<Name, Data>], Else, Catch, Method>;
    on(
        handlerOrName: EluentHandler | string,
        onArg?: EluentStatus | readonly EluentStatus[],
        resolverArg?: EluentResponseResolver<unknown>
    ): EluentClient<any, any, any, any> {
        let name, on, resolver;

        if (typeof handlerOrName === 'string') {
            name = handlerOrName;
            on = onArg!;
            resolver = resolverArg!;
        }
        else {
            name = handlerOrName.name;
            on = handlerOrName.on;
            resolver = handlerOrName.resolver;
        }

        const handler: EluentResponseHandler = Object.freeze({
            name,
            on: Array.isArray(on) ? Object.freeze([...on]) : on,
            resolver
        });

        return this.#clone(state => {
            state.handlers = [...state.handlers, optimizeHandler(handler),];
        });
    };

    else<const Name extends string, const Data>(
        handler: EluentFallbackHandler<Name, Data>,
    ): EluentClient<On, EluentFallbackHandler<Name, Data>, Catch, Method>;
    else<const Name extends string, const Data>(
        name: Name,
        resolver: EluentResponseResolver<Data>,
    ): EluentClient<On, EluentFallbackHandler<Name, Data>, Catch, Method>;
    else(
        handlerOrName: EluentFallbackHandler | string,
        resolverArg?: EluentResponseResolver<unknown>,
    ): EluentClient<On, EluentFallbackHandler, Catch, Method> {
        let name, resolver;

        if (typeof handlerOrName === 'string') {
            name = handlerOrName;
            resolver = resolverArg!;
        }
        else {
            name = handlerOrName.name;
            resolver = handlerOrName.resolver;
        }

        const fallback: EluentFallbackHandler = Object.freeze({
            name,
            on: true,
            resolver
        });

        return this.#clone(state => state.fallback = fallback);
    }

    catch<const Name extends string, const Data>(
        handler: EluentExceptionHandler<Name, Data>,
    ): EluentClient<On, Else, EluentExceptionHandler<Name, Data>, Method>;
    catch<const Name extends string, const Data>(
        name: Name,
        resolver: EluentExceptionResolver<Data>,
    ): EluentClient<On, Else, EluentExceptionHandler<Name, Data>, Method>;
    catch(
        handlerOrName: EluentExceptionHandler | string,
        resolverArg?: EluentExceptionResolver<unknown>,
    ): EluentClient<On, Else, EluentExceptionHandler, Method> {
        let name, resolver;

        if (typeof handlerOrName === 'string') {
            name = handlerOrName;
            resolver = resolverArg!;
        }
        else {
            name = handlerOrName.name;
            resolver = handlerOrName.resolver;
        }

        const catcher: EluentExceptionHandler = Object.freeze({
            name,
            on: false,
            resolver
        });

        return this.#clone(state => state.catcher = catcher);
    }

    throw(resolver?: EluentThrower): EluentClient<On, never, Catch, Method>;
    throw(
        on: EluentStatus | readonly EluentStatus[],
        resolver?: EluentThrower
    ): EluentClient<On, Else, Catch, Method>;
    throw(
        onOrResolver?: EluentStatus | readonly EluentStatus[] | EluentThrower,
        resolverArg?: EluentThrower
    ): EluentClient<any, any, any, any> {
        let on: EluentThrowHandler['on'], resolver: EluentThrowHandler['resolver'] | undefined;

        if (typeof onOrResolver === 'function' || onOrResolver === undefined) {
            on = true;
            resolver = onOrResolver;
        }
        else {
            on = onOrResolver;
            resolver = resolverArg;
        }

        const handler: EluentThrowHandler = Object.freeze({
            name: null,
            on: Array.isArray(on) ? Object.freeze([...on]) : on,
            resolver: resolver ?? defaultEluentThrower
        });

        return this.#clone(state => {
            if (on === true)
                state.fallback = handler;
            else
                state.handlers = [...state.handlers, optimizeHandler(handler),];
        });
    }


    method<Method extends EluentMethod>(method: Method): EluentClient<On, Else, Catch, Method> {
        return this.#clone(state => state.method = method);
    }



    #makeBody(body: EluentRequestBody | undefined, headers: Headers): BodyInit | undefined {
        let bodyInit: BodyInit | undefined;

        if (body !== undefined) {
            if (
                typeof body === 'string' ||
                body instanceof Blob ||
                body instanceof FormData ||
                body instanceof URLSearchParams ||
                body instanceof ArrayBuffer ||
                body instanceof ReadableStream ||
                ArrayBuffer.isView(body)
            ) {
                bodyInit = body;
            }
            else {
                if (!headers.has('Content-Type'))
                    headers.set('Content-Type', 'application/json');

                bodyInit = JSON.stringify(body);
            }

            return bodyInit;
        }

        return;
    }

    #makeRequestInit(method: string, headers: Headers, body?: BodyInit, signal?: AbortSignal): RequestInit {
        type EluentRequestInit = RequestInit & { duplex?: 'half'; };

        let {
            cache, credentials, integrity,
            keepalive, mode, priority, redirect,
            referrer, referrerPolicy,
        } = this.#state;

        const duplex = body instanceof ReadableStream ? 'half' : undefined;

        const requestInit: EluentRequestInit = Object.freeze({
            method, body, duplex,
            cache, credentials, headers, integrity,
            keepalive, mode, priority,
            redirect, referrer, referrerPolicy, signal
        });

        return requestInit;
    };

    // TODO: EluentBody - class which will handle the Body
    async request(method: EluentMethod, body?: EluentRequestBody, signal?: AbortSignal): Promise<EluentResult<[...On, Catch], Else>> {
        let response: Response | undefined;
        let responseBody: EluentResponseBody | undefined;

        let origin!: EluentErrorOrigin;

        try {
            const headers = this.#state.headers.toHeaders();

            origin = { type: 'body', value: body };

            const bodyInit = this.#makeBody(body, headers);

            const requestInit: RequestInit = this.#makeRequestInit(method, headers, bodyInit, signal);            

            origin = { type: 'fetch', value: requestInit };

            response = await (this.#state.fetcher ?? fetch)(this.url.href, requestInit);

            responseBody = response;

            const context = { body: responseBody, headers: response.headers, status: response.status, };

            for (const optimized of this.#state.handlers) {
                if (!optimized.is(response.status))
                    continue;

                const handler = optimized.handler;

                origin = { type: 'handler', value: handler };

                return {
                    name: handler.name,
                    handler,
                    status: response.status,
                    headers: response.headers,
                    body: responseBody,
                    data: await handler.resolver(context)
                } as EluentResult<[...On, Catch], Else>;
            }

            const fallback = this.#state.fallback ?? null;

            origin = { type: 'fallback', value: fallback };

            return {
                name: fallback?.name ?? null,
                handler: fallback,
                status: response.status,
                headers: response.headers,
                body: responseBody,
                data: await fallback?.resolver(context)
            } as EluentResult<[...On, Catch], Else>;
        }
        catch (error) {
            const { catcher: catcher } = this.#state;

            if (!catcher) throw error;

            const context = { body: responseBody, headers: response?.headers, status: response?.status, error, origin };

            return {
                name: catcher.name,
                handler: catcher,
                status: response?.status,
                headers: response?.headers,
                body: responseBody,
                data: await catcher.resolver(context),
            } as EluentResult<[...On, Catch], Else>;
        }
    }

    async get(signal?: AbortSignal) { return this.request('GET', undefined, signal); }
    async head(signal?: AbortSignal) { return this.request('HEAD', undefined, signal); }
    async post(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('POST', body, signal); }
    async put(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('PUT', body, signal); }
    async patch(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('PATCH', body, signal); }
    async delete(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('DELETE', body, signal); }

    async execute(...args: EluentExecuteArgs<Method>): Promise<EluentResult<[...On, Catch], Else>> {
        const method = this.#state.method;

        if (method === undefined)
            throw new TypeError('No HTTP method configured');

        if (method === 'GET' || method === 'HEAD')
            return this.request(method, undefined, args[0] as AbortSignal | undefined);

        return this.request(method, args[0] as EluentRequestBody | undefined, args[1]);
    }
}

export const eluent = EluentClient.empty;