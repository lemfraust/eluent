export type EluentStatusWildcard = 'x';

export type EluentStatusClass = '1' | '2' | '3' | '4' | '5' | EluentStatusWildcard;

export type EluentStatusPattern = `${EluentStatusClass}${EluentStatusWildcard}${EluentStatusWildcard}`;

export type EluentStatus = number | EluentStatusPattern | (string & {});

export type EluentParser<Context, Result> = (context: Context) => Result;

export type EluentFetcher = (input: string, init?: RequestInit,) => Promise<Response>;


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
        raw: unknown;
        body: unknown;
        data: Awaited<Data>;
    } : {
        name: null;
        handler: null;
        status: number;
        headers: Headers;
        raw: unknown;
        body: unknown;
        data: undefined;
    };

export type EluentResult<Handlers extends readonly EluentHandler[], Fallback extends EluentHandler | null> =
    | EluentHandlerResult<Handlers[number]>
    | EluentHandlerResult<Fallback>;


export type EluentResponseContext = {
    status: number;
    headers: Headers;
    body: unknown;
};

export type EluentExceptionContext = {
    status: number | undefined;
    headers: Headers | undefined;
    body: unknown;
    error: unknown;
};

export type EluentResponseHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, EluentStatus | readonly EluentStatus[], EluentResponseContext, Result>;

export type EluentFallbackHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, true, EluentResponseContext, Result>;

export type EluentExceptionHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, false, EluentExceptionContext, Result>;


export type EluentHeaders = Record<string, string>;

export type EluentParams = Record<string, string | number | boolean | null | undefined>;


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

type EluentSettings = {
    base: string;
    path?: string;
    fetcher?: EluentFetcher;
    handlers: EluentOptimizedHandler[];
    fallback?: EluentFallbackHandler;
    catcher?: EluentExceptionHandler;
    params?: URLSearchParams;

} & Pick<RequestInit,
    'cache' | 'credentials' | 'headers' |
    'integrity' | 'keepalive' | 'mode' | 'priority' |
    'redirect' | 'referrer' | 'referrerPolicy' | 'signal'
>;

export class EluentClient<
    On extends readonly EluentResponseHandler[] = [],
    Else extends EluentFallbackHandler | null = null,
    Catch extends EluentExceptionHandler = never
> {
    #settings: EluentSettings;

    constructor(base: string) {
        if (base.endsWith('/'))
            base = base.replace(/\/+$/, '');

        this.#settings = { base, handlers: [] };
    }

    get urlBase() { return this.#settings.base; }

    get urlPath() { return this.#settings.path ?? ''; }

    get urlFull() { return this.urlPath ? `${this.urlBase}/${this.urlPath}` : this.urlBase; }

    get urlParams() { return this.#settings.params?.toString(); }

    get urlComplete() {
        return this.urlParams
            ? `${this.urlFull}?${this.urlParams}`
            : this.urlFull;
    }

    #clone<
        NewHandlers extends readonly EluentResponseHandler[] = On,
        NewFallback extends EluentFallbackHandler | null = Else,
        NewCatcher extends EluentExceptionHandler = Catch
    >(alter: (settings: EluentSettings) => void) {
        const result = new EluentClient<NewHandlers, NewFallback, NewCatcher>('');

        result.#settings = { ...this.#settings };

        alter(result.#settings);

        return result;
    }

    fetcher(fn?: EluentFetcher) {
        return this.#clone(settings => settings.fetcher = fn);
    }    

    path(path: string | undefined): EluentClient<On, Else, Catch> {
        if (path)
            path = path.replace(/^\/+|\/+$/g, '');

        return this.#clone(settings => {
            settings.path = path ? [settings.path, path].filter(Boolean).join('/') : undefined;
        });

    }

    param(name: string, value: EluentParams[string], append: boolean = false): EluentClient<On, Else, Catch> {
        if (value === null || value === undefined)
            return this;

        return this.#clone(settings => {
            const params = new URLSearchParams(settings.params);

            if (append)
                params.append(name, String(value));
            else
                params.set(name, String(value));

            settings.params = params;
        });
    }

    params(values: EluentParams | ([string, EluentParams[string]][]) | undefined, append: boolean = false): EluentClient<On, Else, Catch> {
        return this.#clone(settings => {
            if (values) {
                const params = new URLSearchParams(settings.params ? [...settings.params.entries()] : undefined);

                if (!Array.isArray(values))
                    values = Object.entries(values);

                for (const [name, value] of values) {
                    if (value !== null && value !== undefined)
                        if (append)
                            params.append(name, String(value));
                        else
                            params.set(name, String(value));
                }

                settings.params = params;
            }
            else
                settings.params = undefined;

        });
    };

    cache(value: RequestInit['cache']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => { settings.cache = value; });
    };

    credentials(value: RequestInit['credentials']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => { settings.credentials = value; });
    };

    header(name: string, value: EluentHeaders[string], append: boolean = false): EluentClient<On, Else, Catch> {
        return this.#clone(settings => {

            const headers = new Headers(settings.headers);

            if (append)
                headers.append(name, value);
            else
                headers.set(name, value);

            settings.headers = headers;
        });
    };

    headers(values: EluentHeaders | ([string, EluentHeaders[string]][]) | undefined, append: boolean = false): EluentClient<On, Else, Catch> {
        return this.#clone(settings => {

            if (values) {
                const headers = new Headers(settings.headers);

                if (!Array.isArray(values))
                    values = Object.entries(values);

                for (const [name, value] of values) {
                    if (append)
                        headers.append(name, value);
                    else
                        headers.set(name, value);
                }

                settings.headers = headers;
            }
            else
                settings.headers = undefined;

        });
    };

    integrity(value: RequestInit['integrity']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.integrity = value);
    }

    keepalive(value: RequestInit['keepalive']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.keepalive = value);
    }

    mode(value: RequestInit['mode']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.mode = value);
    }

    priority(value: RequestInit['priority']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.priority = value);
    }

    redirect(value: RequestInit['redirect']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.redirect = value);
    }

    referrer(value: RequestInit['referrer']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.referrer = value);
    }

    referrerPolicy(value: RequestInit['referrerPolicy']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => settings.referrerPolicy = value);
    }

    signal(signal: RequestInit['signal']): EluentClient<On, Else, Catch> {
        return this.#clone(settings => { settings.signal = signal; });
    };

    on<const Name extends string, const Data>(handler: EluentResponseHandler<Name, Data>,
    ): EluentClient<[...On, EluentResponseHandler<Name, Data>], Else, Catch>;
    on<const Name extends string, const Data>(
        name: Name, on: EluentStatus | readonly EluentStatus[], parser: EluentParser<EluentResponseContext, Data>,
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

        return this.#clone(settings => {
            settings.handlers = [...settings.handlers, optimizeHandler(handler),];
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

        return this.#clone(settings => settings.fallback = fallback);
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

        return this.#clone(settings => settings.catcher = catcher);
    }

    makeRequestInit(method?: string, body?: unknown): RequestInit {
        let {
            cache, credentials, headers, integrity,
            keepalive, mode, priority, redirect,
            referrer, referrerPolicy, signal,
        } = this.#settings;

        headers = headers ? new Headers(headers) : undefined;

        let bodyInit: BodyInit | undefined;

        if (body !== undefined) {
            if (
                typeof body === 'string' ||
                body instanceof Blob ||
                body instanceof FormData ||
                body instanceof URLSearchParams ||
                body instanceof ArrayBuffer ||
                ArrayBuffer.isView(body) ||
                body instanceof ReadableStream
            ) {
                bodyInit = body as BodyInit;
            }
            else {
                if (!(headers = headers ?? new Headers()).has('Content-Type'))
                    headers.set('Content-Type', 'application/json');

                bodyInit = JSON.stringify(body);
            }
        }

        const requestInit: RequestInit = {
            method,
            body: bodyInit,
            cache, credentials, headers, integrity,
            keepalive, mode, priority,
            redirect, referrer, referrerPolicy, signal
        };

        return requestInit;
    };

    async request(method: string, body?: unknown): Promise<EluentResult<[...On, Catch], Else>> {
        let response;
        let bodyText;
        let responseBody: unknown;

        try {
            const requestInit: RequestInit = this.makeRequestInit(method, body);

            response = await (this.#settings.fetcher ?? fetch)(this.urlComplete, requestInit);

            // TODO: Expand into regular body - maybe make body as a class
            bodyText = await response.text();

            responseBody = bodyText || undefined;

            if (bodyText && /(?:\/|\+)json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? ''))
                responseBody = JSON.parse(bodyText);

            const context = { body: responseBody, headers: response.headers, status: response.status, };

            for (const optimized of this.#settings.handlers) {
                if (!optimized.is(response.status))
                    continue;

                const handler = optimized.handler;


                return {
                    name: handler.name,
                    handler,
                    status: response.status,
                    headers: response.headers,
                    raw: bodyText,
                    body: responseBody,
                    data: await handler.parser(context),
                } as EluentResult<[...On, Catch], Else>;
            }

            const fallback = this.#settings.fallback ?? null;

            return {
                name: fallback?.name ?? null,
                handler: fallback,
                status: response.status,
                headers: response.headers,
                raw: bodyText,
                body: responseBody,
                data: await fallback?.parser(context)
            } as EluentResult<[...On, Catch], Else>;
        }
        catch (error) {
            const { catcher: catcher } = this.#settings;

            if (!catcher) throw error;

            const context = { body: responseBody, headers: response?.headers, status: response?.status, error };

            return {
                name: catcher.name,
                handler: catcher,
                status: response?.status,
                headers: response?.headers,
                raw: bodyText,
                body: responseBody,
                data: await catcher.parser(context),
            } as EluentResult<[...On, Catch], Else>;
        }
    }

    async get() { return this.request('GET'); }
    async head() { return this.request('HEAD'); }
    async post(body?: unknown) { return this.request('POST', body); }
    async put(body?: unknown) { return this.request('PUT', body); }
    async patch(body?: unknown) { return this.request('PATCH', body); }
    async delete(body?: unknown) { return this.request('DELETE', body); }
}
