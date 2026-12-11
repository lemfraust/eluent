export type EluentStatus = number | string;

export type EluentParser<Context, Result> = (context: Context) => Result;

export type EluentHandler<Name extends string = string, On = any, Context = any, Result = unknown> = {
    name: Name;
    on: On;
    parser: EluentParser<Context, Result>;
};

export type EluentBodyType = 'text' | 'json' | 'unknown';

export type EluentHandlerResult<Handler extends EluentHandler | null> =
    Handler extends EluentHandler<infer Name, infer On, infer _Context, infer Data> ?
    {
        name: Name;
        handler: Handler;
        status: number | (On extends null ? undefined : never);
        statustext?: string;
        headers: Headers | (On extends null ? undefined : never);
        type: EluentBodyType;
        raw: unknown;
        body: unknown;
        data: Awaited<Data>;
    } : {
        name: null;
        handler: null;
        status: number;
        statustext?: string;
        headers: Headers;
        type: EluentBodyType;
        raw: unknown;
        body: unknown;
        data: undefined;
    };

export type EluentResult<Handlers extends readonly EluentHandler[]> =
    | EluentHandlerResult<Handlers[number]>
    | EluentHandlerResult<null>;


export type EluentResponseContext = {
    status: number;
    headers: Headers;
    type: EluentBodyType;
    body: unknown;
};

export type EluentExceptionContext = {
    status: number | undefined;
    headers: Headers | undefined;
    type: EluentBodyType;
    body: unknown;
    error: unknown;
};

export type EluentResponseHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, EluentStatus | readonly EluentStatus[], EluentResponseContext, Result>;

export type EluentExceptionHandler<Name extends string = string, Result = unknown> =
    EluentHandler<Name, null, EluentExceptionContext, Result>;


export type EluentHeaders = Record<string, string>;

export type EluentParams = Record<string, string | number | boolean | null | undefined>;


type EluentOptimizedHandler = { is: (status: number) => boolean, handler: EluentResponseHandler; };

const optimizeHandler = (handler: EluentResponseHandler<string>): EluentOptimizedHandler => {
    // KEEPING IT BORING REGEX FOR NOW
    const on = Array.isArray(handler.on)
        ? [...handler.on]
        : [handler.on];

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
    handlers: EluentOptimizedHandler[];
    catcher?: EluentExceptionHandler;
    params?: URLSearchParams;

} & Pick<RequestInit,
    'cache' | 'credentials' | 'headers' |
    'integrity' | 'keepalive' | 'mode' | 'priority' |
    'redirect' | 'referrer' | 'referrerPolicy' | 'signal'
>;

export class Eluent<Handlers extends readonly EluentResponseHandler[] = [], Catcher extends EluentExceptionHandler = never> {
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
        NewHandlers extends readonly EluentResponseHandler[] = Handlers,
        NewCatcher extends EluentExceptionHandler = Catcher
    >(alter: (settings: EluentSettings) => void) {
        const result = new Eluent<NewHandlers, NewCatcher>('');

        result.#settings = { ...this.#settings };

        alter(result.#settings);

        return result;
    }

    path(path: string | undefined): Eluent<Handlers, Catcher> {
        if (path)
            path = path.replace(/^\/+|\/+$/g, '');

        return this.#clone(settings => {
            settings.path = path ? [settings.path, path].filter(Boolean).join('/') : undefined;
        });

    }

    param(name: string, value: EluentParams[string], append: boolean = false): Eluent<Handlers, Catcher> {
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

    params(values: EluentParams | ([string, EluentParams[string]][]) | undefined, append: boolean = false): Eluent<Handlers, Catcher> {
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

    cache(value: RequestInit['cache']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => { settings.cache = value; });
    };

    credentials(value: RequestInit['credentials']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => { settings.credentials = value; });
    };

    header(name: string, value: EluentHeaders[string], append: boolean = false): Eluent<Handlers, Catcher> {
        return this.#clone(settings => {

            const headers = new Headers(settings.headers);

            if (append)
                headers.append(name, value);
            else
                headers.set(name, value);

            settings.headers = headers;
        });
    };

    headers(values: EluentHeaders | ([string, EluentHeaders[string]][]) | undefined, append: boolean = false): Eluent<Handlers, Catcher> {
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

    integrity(value: RequestInit['integrity']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.integrity = value);
    }

    keepalive(value: RequestInit['keepalive']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.keepalive = value);
    }

    mode(value: RequestInit['mode']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.mode = value);
    }

    priority(value: RequestInit['priority']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.priority = value);
    }

    redirect(value: RequestInit['redirect']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.redirect = value);
    }

    referrer(value: RequestInit['referrer']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.referrer = value);
    }

    referrerPolicy(value: RequestInit['referrerPolicy']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => settings.referrerPolicy = value);
    }

    signal(signal: RequestInit['signal']): Eluent<Handlers, Catcher> {
        return this.#clone(settings => { settings.signal = signal; });
    };

    on<const Name extends string, const Data>(handler: EluentResponseHandler<Name, Data>,
    ): Eluent<[...Handlers, EluentResponseHandler<Name, Data>], Catcher>;
    on<const Name extends string, const Data>(
        name: Name, on: EluentStatus | readonly EluentStatus[], parser: EluentParser<EluentResponseContext, Data>,
    ): Eluent<[...Handlers, EluentResponseHandler<Name, Data>], Catcher>;
    on(
        handlerOrName: EluentHandler | string,
        onArg?: EluentStatus | readonly EluentStatus[],
        parserArg?: EluentParser<EluentResponseContext, unknown>
    ): Eluent<any, any> {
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

    catch<const Name extends string, const Data>(
        handler: EluentExceptionHandler<Name, Data>,
    ): Eluent<Handlers, EluentExceptionHandler<Name, Data>>;
    catch<const Name extends string, const Data>(
        name: Name,
        parser: EluentParser<EluentExceptionContext, Data>,
    ): Eluent<Handlers, EluentExceptionHandler<Name, Data>>;
    catch(
        handlerOrName: EluentExceptionHandler | string,
        parserArg?: EluentParser<EluentExceptionContext, unknown>,
    ): Eluent<Handlers, EluentExceptionHandler> {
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
            on: null,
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

    async request(method: string, body?: unknown): Promise<EluentResult<[...Handlers, Catcher]>> {
        let response;
        let bodyText;
        let responseBody: unknown;
        let type: EluentBodyType = 'unknown';

        try {
            const requestInit: RequestInit = this.makeRequestInit(method, body);

            response = await fetch(this.urlComplete, requestInit);

            bodyText = await response.text();

            responseBody = bodyText || undefined;


            if (bodyText && /(?:\/|\+)json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) {
                responseBody = JSON.parse(bodyText);
                type = 'json';
            }
            else {
                type = 'text';
            }

            for (const optimized of this.#settings.handlers) {
                if (!optimized.is(response.status))
                    continue;

                const handler = optimized.handler;

                return {
                    name: handler.name,
                    status: response.status,
                    statustext: response.statusText,
                    handler,
                    type,
                    raw: bodyText,
                    body: responseBody,
                    data: await handler.parser({ body: responseBody, headers: response.headers, status: response.status, type }),
                    headers: response.headers,
                } as EluentResult<[...Handlers, Catcher]>;
            }

            return {
                name: null,
                status: response.status,
                statustext: response.statusText,
                handler: null,
                type,
                raw: bodyText,
                body: responseBody,
                headers: response.headers,
                data: undefined
            } as EluentResult<[...Handlers, Catcher]>;
        }
        catch (error) {
            const { catcher } = this.#settings;

            if (!catcher) throw error;

            const type = 'unknown';

            return {
                name: catcher.name,
                handler: catcher,
                headers: response?.headers,
                status: response?.status,
                statustext: response?.statusText,
                type,
                raw: bodyText,
                body: responseBody,
                data: await catcher.parser({ body: responseBody, headers: response?.headers, status: response?.status, error, type }),
            } as EluentResult<[...Handlers, Catcher]>;
        }
    }

    async get() { return this.request('GET'); }
    async head() { return this.request('HEAD'); }
    async post(body?: unknown) { return this.request('POST', body); }
    async put(body?: unknown) { return this.request('PUT', body); }
    async patch(body?: unknown) { return this.request('PATCH', body); }
    async delete(body?: unknown) { return this.request('DELETE', body); }
}
