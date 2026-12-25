import type { EluentRequestBody, EluentResponseBody } from "./EluentBody";
import type { EluentHeaders } from "./EluentHeaders";
import type { EluentAction } from "./EluentTypes";
import { EluentUrl, EluentUrlInput, EluentUrlPartSelection, type EluentUrlQuery, type EluentUrlQueryValue } from "./EluentUrl";


export type EluentStatusWildcard = 'x';

export type EluentStatusClass = '2' | '3' | '4' | '5' | EluentStatusWildcard;

export type EluentStatusPattern = `${EluentStatusClass}${EluentStatusWildcard}${EluentStatusWildcard}`;

export type EluentStatus = number | EluentStatusPattern | (string & {});


export type EluentParser<Context, Result> = (context: Context) => Result;

export type EluentFetcher = (input: string, init?: RequestInit) => Promise<Response>;


export type EluentHandler<Name extends string = string, On = any, Context = any, Result = unknown> = {
    name: Name;
    on: On;
    parser: EluentParser<Context, Result>;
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
    error: unknown;
};

export type EluentResponseHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, EluentStatus | readonly EluentStatus[], EluentResponseContext, Result>;

export type EluentFallbackHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, true, EluentResponseContext, Result>;

export type EluentExceptionHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, false, EluentExceptionContext, Result>;



type EluentOptimizedHandler = { is: (status: number) => boolean, handler: EluentResponseHandler; };

const optimizeHandler = (handler: EluentResponseHandler<string>): EluentOptimizedHandler => {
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

type EluentState = {
    url: EluentUrl;
    fetcher?: EluentFetcher;
    handlers: EluentOptimizedHandler[];
    fallback?: EluentFallbackHandler;
    catcher?: EluentExceptionHandler;
} & Pick<RequestInit,
    'cache' | 'credentials' | 'headers' |
    'integrity' | 'keepalive' | 'mode' | 'priority' |
    'redirect' | 'referrer' | 'referrerPolicy'
>;

// Class
const emptyState: EluentState = Object.freeze({ url: EluentUrl.empty, handlers: Object.freeze([]) as any as EluentOptimizedHandler[] });

export class EluentClient<
    On extends readonly EluentResponseHandler[] = [],
    Else extends EluentFallbackHandler | null = null,
    Catch extends EluentExceptionHandler = never
> {
    #state: EluentState = emptyState;

    static #empty = new EluentClient<any, any, any>();
    static get empty(): EluentClient { return this.#empty as unknown as EluentClient; }

    #clone<
        NewHandlers extends readonly EluentResponseHandler[] = On,
        NewFallback extends EluentFallbackHandler | null = Else,
        NewCatcher extends EluentExceptionHandler = Catch
    >(alter: (state: EluentState) => void) {
        const result = new EluentClient<NewHandlers, NewFallback, NewCatcher>();

        result.#state = { ...this.#state };

        alter(result.#state);

        return result;
    }

    get url() { return this.#state.url; }


    // URL SETTERS
    to(url: URL | EluentUrl, parts?: EluentUrlPartSelection): EluentClient<On, Else, Catch>;
    to(url: string, parts?: EluentUrlPartSelection, input?: EluentUrlInput): EluentClient<On, Else, Catch>;
    to(url: string | URL | EluentUrl, parts?: EluentUrlPartSelection, input?: EluentUrlInput): EluentClient<On, Else, Catch> {
        parts ??= true;
        input ??= 'encoded';
        return this.#clone(state => state.url = typeof url === 'string'
            ? state.url.with(url, parts, input)
            : state.url.with(url, parts));
    }

    root(url: string, input?: EluentUrlInput): EluentClient<On, Else, Catch>;
    root(url: URL | EluentUrl): EluentClient<On, Else, Catch>;
    root(url: string | URL | EluentUrl, input?: EluentUrlInput): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.url = typeof url === 'string' ? state.url.withRoot(url, input ?? 'encoded') : state.url.withRoot(url));
    }

    segments(values: string | string[], input: EluentUrlInput = 'text'): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.url = state.url.withSegments(Array.isArray(values) ? values : [values], 'append', input));
    }

    path(values: string | string[], input: EluentUrlInput = 'text'): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.url = state.url.withPath(Array.isArray(values) ? values : [values], 'append', input));
    };

    slash(value: boolean = true) {
        return this.#clone(state => state.url = state.url.withSlash(value));
    }

    param(key: string, value: EluentUrlQueryValue, action: EluentAction = 'replace', input: EluentUrlInput = 'text') {
        return this.#clone(state => state.url = state.url.withQuery({ [key]: value }, action, input));
    }

    params(values: EluentUrlQuery, action: EluentAction = 'replace', input: EluentUrlInput = 'text'): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.url = state.url.withQuery(values, action, input));
    };


    fetcher(value: EluentFetcher) {
        return this.#clone(state => state.fetcher = value);
    }


    cache(value: RequestInit['cache']): EluentClient<On, Else, Catch> {
        return this.#clone(state => { state.cache = value; });
    };

    credentials(value: RequestInit['credentials']): EluentClient<On, Else, Catch> {
        return this.#clone(state => { state.credentials = value; });
    };

    header(name: string, value: string, action: EluentAction = 'replace'): EluentClient<On, Else, Catch> {
        return this.#clone(state => {

            const headers = new Headers(state.headers);

            if (action === 'append')
                headers.append(name, value);
            else
                headers.set(name, value);

            state.headers = headers;
        });
    };

    headers(values: EluentHeaders, action: EluentAction = 'replace'): EluentClient<On, Else, Catch> {
        return this.#clone(state => {

            if (values) {
                const headers = new Headers(state.headers);

                if (!Array.isArray(values))
                    values = Object.entries(values);

                for (const [name, value] of values) {
                    if (action === 'replace')
                        headers.append(name, value);
                    else
                        headers.set(name, value);
                }

                state.headers = headers;
            }
            else
                state.headers = undefined;

        });
    };

    integrity(value: RequestInit['integrity']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.integrity = value);
    };

    keepalive(value: RequestInit['keepalive']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.keepalive = value);
    };

    mode(value: RequestInit['mode']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.mode = value);
    };

    priority(value: RequestInit['priority']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.priority = value);
    };

    redirect(value: RequestInit['redirect']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.redirect = value);
    };

    referrer(value: RequestInit['referrer']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.referrer = value);
    };

    referrerPolicy(value: RequestInit['referrerPolicy']): EluentClient<On, Else, Catch> {
        return this.#clone(state => state.referrerPolicy = value);
    };

    on<const Name extends string, const Data>(
        handler: EluentResponseHandler<Name, Data>,
    ): EluentClient<[...On, EluentResponseHandler<Name, Data>], Else, Catch>;
    on<const Name extends string, const Data>(
        name: Name,
        on: EluentStatus | readonly EluentStatus[],
        parser: EluentParser<EluentResponseContext, Data>,
    ): EluentClient<[...On, EluentResponseHandler<Name, Data>], Else, Catch>;
    on(
        handlerOrName: EluentHandler | string,
        onArg?: EluentStatus | readonly EluentStatus[],
        parserArg?: EluentParser<EluentResponseContext, unknown>
    ): EluentClient<any, any, any> {
        let name, on, parser;

        if (typeof handlerOrName === 'string') {
            name = handlerOrName;
            on = onArg!;
            parser = parserArg!;
        }
        else {
            name = handlerOrName.name;
            on = handlerOrName.on;
            parser = handlerOrName.parser;
        }

        const handler: EluentResponseHandler = Object.freeze({
            name,
            on: Array.isArray(on) ? Object.freeze([...on]) : on,
            parser
        });

        return this.#clone(state => {
            state.handlers = [...state.handlers, optimizeHandler(handler),];
        });
    };

    else<const Name extends string, const Data>(
        handler: EluentFallbackHandler<Name, Data>,
    ): EluentClient<On, EluentFallbackHandler<Name, Data>, Catch>;
    else<const Name extends string, const Data>(
        name: Name,
        parser: EluentParser<EluentResponseContext, Data>,
    ): EluentClient<On, EluentFallbackHandler<Name, Data>, Catch>;
    else(
        handlerOrName: EluentFallbackHandler | string,
        parserArg?: EluentParser<EluentResponseContext, unknown>,
    ): EluentClient<On, EluentFallbackHandler, Catch> {
        let name, parser;

        if (typeof handlerOrName === 'string') {
            name = handlerOrName;
            parser = parserArg!;
        }
        else {
            name = handlerOrName.name;
            parser = handlerOrName.parser;
        }

        const fallback: EluentFallbackHandler = Object.freeze({
            name,
            on: true,
            parser
        });

        return this.#clone(state => state.fallback = fallback);
    }

    catch<const Name extends string, const Data>(
        handler: EluentExceptionHandler<Name, Data>,
    ): EluentClient<On, Else, EluentExceptionHandler<Name, Data>>;
    catch<const Name extends string, const Data>(
        name: Name,
        parser: EluentParser<EluentExceptionContext, Data>,
    ): EluentClient<On, Else, EluentExceptionHandler<Name, Data>>;
    catch(
        handlerOrName: EluentExceptionHandler | string,
        parserArg?: EluentParser<EluentExceptionContext, unknown>,
    ): EluentClient<On, Else, EluentExceptionHandler> {
        let name, parser;

        if (typeof handlerOrName === 'string') {
            name = handlerOrName;
            parser = parserArg!;
        }
        else {
            name = handlerOrName.name;
            parser = handlerOrName.parser;
        }

        const catcher: EluentExceptionHandler = Object.freeze({
            name,
            on: false,
            parser
        });

        return this.#clone(state => state.catcher = catcher);
    }


    #makeRequestInit(method?: string, body?: EluentRequestBody, signal?: AbortSignal): RequestInit {
        type EluentRequestInit = RequestInit & { duplex?: 'half'; };

        let {
            cache, credentials, headers, integrity,
            keepalive, mode, priority, redirect,
            referrer, referrerPolicy,
        } = this.#state;

        headers = headers ? new Headers(headers) : undefined;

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
                if (!(headers = headers ?? new Headers()).has('Content-Type'))
                    headers.set('Content-Type', 'application/json');

                bodyInit = JSON.stringify(body);
            }
        }

        const requestInit: EluentRequestInit = {
            method,
            body: bodyInit,
            cache, credentials, headers, integrity,
            keepalive, mode, priority,
            redirect, referrer, referrerPolicy, signal,
        };

        if (bodyInit instanceof ReadableStream)
            requestInit.duplex = 'half';

        return requestInit;
    };

    // TODO: EluentBody - class which will handle the Body
    async request(method: string, body?: EluentRequestBody, signal?: AbortSignal): Promise<EluentResult<[...On, Catch], Else>> {
        let response: Response | undefined;
        let responseBody: EluentResponseBody | undefined;

        try {
            const requestInit: RequestInit = this.#makeRequestInit(method, body, signal);

            response = await (this.#state.fetcher ?? fetch)(this.url.href, requestInit);

            responseBody = response;

            const context = { body: responseBody, headers: response.headers, status: response.status, };

            for (const optimized of this.#state.handlers) {
                if (!optimized.is(response.status))
                    continue;

                const handler = optimized.handler;


                return {
                    name: handler.name,
                    handler,
                    status: response.status,
                    headers: response.headers,
                    body: responseBody,
                    data: await handler.parser(context),
                } as EluentResult<[...On, Catch], Else>;
            }

            const fallback = this.#state.fallback ?? null;

            return {
                name: fallback?.name ?? null,
                handler: fallback,
                status: response.status,
                headers: response.headers,
                body: responseBody,
                data: await fallback?.parser(context)
            } as EluentResult<[...On, Catch], Else>;
        }
        catch (error) {
            const { catcher: catcher } = this.#state;

            if (!catcher) throw error;

            const context = { body: responseBody, headers: response?.headers, status: response?.status, error };

            return {
                name: catcher.name,
                handler: catcher,
                status: response?.status,
                headers: response?.headers,
                body: responseBody,
                data: await catcher.parser(context),
            } as EluentResult<[...On, Catch], Else>;
        }
    }

    async get(signal?: AbortSignal) { return this.request('GET', undefined, signal); }
    async head(signal?: AbortSignal) { return this.request('HEAD', undefined, signal); }
    async post(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('POST', body, signal); }
    async put(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('PUT', body, signal); }
    async patch(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('PATCH', body, signal); }
    async delete(body?: EluentRequestBody, signal?: AbortSignal) { return this.request('DELETE', body, signal); }
}

export const eluent = EluentClient.empty;