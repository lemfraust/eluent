# eluent

An immutable, composable HTTP client for TypeScript with declarative
response handlers and discriminated union results.

---

Eluent lets you compose request configuration, response handling and HTTP
methods into reusable clients and operations. Each composition produces
a new client without changing the original.

## Usage

The following examples introduce request execution, client composition
and response handling.

### Basic Requests

```ts
import { eluent } from 'eluent';

const result = await eluent.to('https://api.example.com/users').get();

if (result.status === 200)
    console.log(await result.body.json());
```

### Reusable Clients

A client can be configured with a destination and reused across
multiple requests.

```ts
const users = eluent.to('https://api.example.com/users');

const result = await users.get();

if (result.status === 200)
    console.log(await result.body.json());
```

Shared configuration can also be composed into clients for different
endpoints.

```ts
const api = eluent
    .to('https://api.example.com')
    .header('Authorization', 'Bearer token');

const users = api.path('users');
const notes = api.path('notes');

const userResult = await users.get();

if (userResult.status === 200)
    console.log(await userResult.body.json());

const noteResult = await notes.get();

if (noteResult.status === 200)
    console.log(await noteResult.body.json());

const created = await notes.post({ title: 'Hello, world!' });

if (created.status === 201)
    console.log(await created.body.json());
```

Both clients retain the shared authorization header. Neither changes
the original API client.

### Response Resolution

Response handlers can be configured on a shared client so that derived
clients inherit the same response handling behavior.

```ts
const jsonApi = api.on('success', [200, 201], ({ body }) => body.json());

const users = jsonApi.path('users');
const notes = jsonApi.path('notes');

const userResult = await users.get();
const created = await notes.post({ title: 'Hello, world!' });

if (userResult.name === 'success')
    console.log(userResult.data);

if (created.name === 'success')
    console.log(created.data);
```

### Reusable Operations

A client can also be configured for a specific operation by binding an
HTTP method and registering response handlers.

```ts
const createNote = api.path('notes')
    .method('POST')
    .on('created', 201, ({ body }) => body.json())
    .on('conflict', 409, () => null)
    .else('unexpected', ({ status }) => status);

const result = await createNote.execute({ title: 'Hello, world!' });

switch (result.name) {
    case 'created':
        console.log(result.data);
        break;
    case 'conflict':
        console.log('Note already exists');
        break;
    case 'unexpected':
        console.log('Unexpected status:', result.data);
        break;
}
```

The caller does not need to choose the HTTP method or inspect status
codes. The result type is inferred from the configured handlers.

### Throwing on Unmatched Responses

Eluent does not throw on HTTP error statuses by default. A throwing
fallback can be configured to throw when no response handler matches.

```ts
const jsonApi = api
    .on('success', [200, 201], ({ body }) => body.json())
    .throw();

const { data } = await jsonApi.path('users').get();
```

Each example derives new clients from the shared configuration; it does
not modify clients created in earlier examples.

---

## Contents

- [Usage](#usage)
  - [Basic Requests](#basic-requests)
  - [Reusable Clients](#reusable-clients)
  - [Response Resolution](#response-resolution)
  - [Reusable Operations](#reusable-operations)
  - [Throwing on Unmatched Responses](#throwing-on-unmatched-responses)
- [Requests](#requests)
  - [Request Methods](#request-methods)
  - [Method Binding](#method-binding)
  - [Request Results](#request-results)
  - [Request Bodies](#request-bodies)
  - [Request Options](#request-options)
  - [Cancellation](#cancellation)
  - [Fetchers](#fetchers)
- [Composition](#composition)
- [URL Composition](#url-composition)
  - [Destinations](#destinations)
  - [Paths and Segments](#paths-and-segments)
  - [Trailing Slash](#trailing-slash)
  - [Component Selection](#component-selection)
  - [Text Encoding](#text-encoding)
  - [URL Callbacks](#url-callbacks)
- [Query Parameters](#query-parameters)
  - [Setting Parameters](#setting-parameters)
  - [Multiple Values](#multiple-values)
  - [Removing Parameters](#removing-parameters)
  - [Query Callbacks](#query-callbacks)
  - [Query Components](#query-components)
- [Headers](#headers)
  - [Setting Headers](#setting-headers)
  - [Removing Headers](#removing-headers)
  - [Header Callbacks](#header-callbacks)
- [Response Handling](#response-handling)
  - [Response Handlers](#response-handlers)
  - [Status Matching and Handler Order](#status-matching-and-handler-order)
  - [Fallback Handlers](#fallback-handlers)
  - [Throwing Handlers](#throwing-handlers)
  - [Exception Handling](#exception-handling)    
  - [Result Type Inference](#result-type-inference)
  - [Handler Objects](#handler-objects)
- [URL Instances (`EluentUrl`)](#url-instances-eluenturl)
  - [URL Components](#url-components)
  - [URL Operations](#url-operations)
  - [Path Composition](#path-composition)
  - [Query Composition](#query-composition)
- [Collections (`EluentCollection`)](#collections-eluentcollection)
  - [Entries and Ordering](#entries-and-ordering)
  - [Collection Inputs](#collection-inputs)
  - [Collection Actions](#collection-actions)
  - [Null and Undefined](#null-and-undefined)
  - [Skip and Limit](#skip-and-limit)
  - [Accessing Entries](#accessing-entries)
  - [Removal](#removal)
- [Query Collections (`EluentQuery`)](#query-collections-eluentquery)
  - [Names and Values](#names-and-values)
  - [Query String Composition](#query-string-composition)
  - [Serialization and Native Interoperability](#serialization-and-native-interoperability)
  - [Client Query Integration](#client-query-integration)
- [Header Collections (`EluentHeaders`)](#header-collections-eluentheaders)
  - [Header Normalization](#header-normalization)
  - [Native Interoperability](#native-interoperability)
  - [Client Header Integration](#client-header-integration)

---

## Requests

Requests execute the current client configuration using the native
Fetch API by default. The HTTP method can be selected at execution time
or configured in advance as part of a reusable operation.

### Request Methods

The following shortcuts execute a request using the corresponding HTTP
method.

| Method | HTTP method |
| --- | --- |
| `.get(signal?)` | GET |
| `.head(signal?)` | HEAD |
| `.post(body?, signal?)` | POST |
| `.put(body?, signal?)` | PUT |
| `.patch(body?, signal?)` | PATCH |
| `.delete(body?, signal?)` | DELETE |

Use `.request(method, body?, signal?)` when the method is selected
explicitly. The method must be one of the six supported `EluentMethod`
values above.

```ts
const user = eluent.to('https://api.example.com/users/123');

const result = await user.patch({ active: true });

// Equivalent execution:
const updated = await user.request('PATCH', { active: true });
```

### Method Binding

Use `.method()` to configure an HTTP method in advance and
`.execute()` to execute the configured request.

```ts
const users = eluent.to('https://example.com/users');

const fetchUsers = users.method('GET');

const createUser = users.method('POST');

await fetchUsers.execute();

await createUser.execute({ name: 'Ada' });
```

The arguments accepted by `execute()` depend on the configured method.

| Configured method | Execution |
| --- | --- |
| GET, HEAD | `.execute(signal?)` |
| POST, PUT, PATCH, DELETE | `.execute(body?, signal?)` |

A method must be configured before `execute()` can be used. Its
arguments are inferred from the configured method.

Configuring another method replaces the previous one. Method binding
does not restrict the use of explicit request methods.

```ts
await fetchUsers.execute(); // GET
await fetchUsers.head();    // HEAD
await fetchUsers.execute(); // GET

await fetchUsers.method('HEAD').execute(); // HEAD
```

The configured method is used exclusively by `execute()`.

### Request Results

All execution methods return a promise resolving to an Eluent result,
not a native `Response`. Without response handlers, the HTTP status,
headers and body remain available directly.

```ts
const result = await eluent.to('https://api.example.com/users').get();

console.log(result.status);
console.log(result.headers.get('Content-Type'));

if (result.status === 200)
    console.log(await result.body.json());
```

| Property | Description |
| --- | --- |
| `status` | HTTP response status |
| `headers` | Native response headers |
| `body` | Native response body interface |
| `name` | Name of the selected handler, or null |
| `handler` | Selected handler, or null |
| `data` | Value resolved by the selected handler, or undefined without one |

HTTP error statuses do not throw by default. Network errors and other
exceptions propagate unless handled. The body follows native Fetch
consumption rules and cannot be read repeatedly.

[Response Handling](#response-handling) explains how to configure named
results and exceptions. Exception results may have no status, headers
or body if a response was not received.

### Request Bodies

Request bodies can be native `BodyInit` values or JSON-serializable
values.

Native body types are passed directly to the fetcher.

```ts
const endpoint = eluent.to('https://example.com/data');

await endpoint.post('Hello');

await endpoint.post(new URLSearchParams({
    name: 'Ada'
}));

const form = new FormData();

form.append('name', 'Ada');

await endpoint.post(form);
```

Other supported values are serialized using `JSON.stringify`.

```ts
await endpoint.post({
    name: 'Ada',
    roles: ['admin', 'editor']
});

await endpoint.post([1, 2, 3]);
await endpoint.post(true);
await endpoint.post(null);
```

JSON serialization sets the `Content-Type` header to `application/json`
when no content type has been configured.

Strings are passed directly rather than JSON-serialized.
An undefined body is omitted, while null is serialized as the JSON
value `null`.

Readable streams are passed with `duplex` set to `half`.

Native body restrictions apply when using the native fetcher.

### Request Options

Request options correspond to their respective `RequestInit` properties.

| Method | Request option |
| --- | --- |
| `.cache(value)` | Cache mode |
| `.credentials(value)` | Credentials mode |
| `.integrity(value)` | Subresource integrity |
| `.keepalive(value)` | Keepalive |
| `.mode(value)` | Request mode |
| `.priority(value)` | Request priority |
| `.redirect(value)` | Redirect mode |
| `.referrer(value)` | Referrer |
| `.referrerPolicy(value)` | Referrer policy |

```ts
const api = eluent
    .to('https://api.example.com')
    .credentials('include')
    .cache('no-store')
    .redirect('follow');
```

### Cancellation

An `AbortSignal` can be supplied for an individual request.

```ts
const controller = new AbortController();
const users = eluent.to('https://api.example.com/users');

const pending = users.get(controller.signal);

controller.abort();

await pending;
```

With native fetch, aborting rejects the request unless the exception is
handled. For methods that accept a body, the signal is the second
argument; `request()` accepts it as its third argument.

### Fetchers

The default fetcher is native `fetch`. Use `.fetcher(value)` to supply
another function that receives the serialized URL and request options
and returns a promise resolving to a `Response`.

```ts
const client = eluent.fetcher(async (input, init) => {
    console.log(init?.method, input);
    return fetch(input, init);
});
```

A fetcher can also supply a synthetic response.

```ts
const mock = eluent.fetcher(async () =>
    new Response('Hello', { status: 200 })
);

const result = await mock.to('https://example.com').get();

console.log(await result.body.text()); // Hello
```

---

## Composition

Configuration methods return new clients that inherit the configuration
of the original client. Each derived client can be configured
independently without affecting the original.

```ts
const api = eluent
    .to('https://api.example.com')
    .header('Accept', 'application/json');

const users = api.path('users');
const notes = api.path('notes');

api.url.href;   // https://api.example.com
users.url.href; // https://api.example.com/users
notes.url.href; // https://api.example.com/notes
```

Both derived clients inherit the same header. Further configuration can
be applied to either independently.

```ts
const activeUsers = users.param('active', true);

activeUsers.url.href; // https://api.example.com/users?active=true
users.url.href;       // https://api.example.com/users
```

The following sections explain how to compose destinations, paths,
query parameters and headers. HTTP methods and response handlers are
also part of a client's configuration.

---

## URL Composition

An Eluent URL is composed of three independently controlled components.

| Component | Description |
| --- | --- |
| `root` | Scheme, host and optional port, or relative root |
| `path` | Ordered path segments and optional trailing slash |
| `query` | Ordered collection of query parameters, when present |

URL composition changes the selected components explicitly instead
of relying on relative URL resolution.

### Destinations

Use `.to(url)` to configure a destination. Inspect the composed URL through
`client.url.href` without executing a request.

```ts
const api = eluent.to('https://example.com/api');

api.url.href; // https://example.com/api
```

The destination may be a string, native `URL`, or an
[`EluentUrl`](#url-instances-eluenturl). By default, `.to()` replaces
the entire URL, including an existing path or query.

### Paths and Segments

Use `.path(value)` to append slash-delimited path components, and
`.segments(value)` to append individual path segments.

Both accept a string or an array of strings.

```ts
const api = eluent.to('https://example.com/api');

api.path('users/123').url.href;
api.path(['users', '123']).url.href;
api.path(['users/123']).url.href;

// All produce https://example.com/api/users/123
```

Unlike `path`, `segments` treats each supplied string as an individual
segment.

```ts
api.path('a/b').url.href;     // https://example.com/api/a/b
api.segments('a/b').url.href; // https://example.com/api/a%2Fb
```

Path strings omit empty segments. Individual segments preserve empty
strings and whitespace.

```ts
api.path('a//b').url.href;           // https://example.com/api/a/b
api.segments(['a', '', 'b']).url.href; // https://example.com/api/a//b
api.segments(' ').url.href;          // https://example.com/api/%20
```

Empty segments are also preserved when importing an existing URL.

```ts
api.to('https://example.com/a//b').url.href;
// https://example.com/a//b
```

Dot segments (`.` and `..`) are not supported.

### Trailing Slash

The trailing slash is controlled independently of the path segments.

Use `.slash()` to enable or disable the trailing slash. Omitting the
argument is equivalent to passing `true`.

```ts
api.path('users/').url.href;
// https://example.com/api/users

api.path('users').slash().url.href;
// https://example.com/api/users/

api.path('users').slash(false).url.href;
// https://example.com/api/users
```

Appending one or more segments clears an existing trailing slash.

```ts
api.path('users').slash().path('123').url.href;
// https://example.com/api/users/123
```

### Component Selection

Use `.to(url)` to replace the entire URL, or supply a selection of
components to replace.

```ts
const client = eluent.to('https://example.com/users?page=1');

const target = 'https://other.org/notes?page=2';

client.to(target).url.href;
// https://other.org/notes?page=2

client.to(target, ['root']).url.href;
// https://other.org/users?page=1

client.to(target, ['path']).url.href;
// https://example.com/notes?page=1

client.to(target, ['root', 'query']).url.href;
// https://other.org/users?page=2

client.to(target, ['path', 'query']).url.href;
// https://example.com/notes?page=2
```

Components not selected for replacement retain their existing values.
Selected components that are absent from the supplied URL are cleared.

```ts
client.to('https://other.org', ['query']).url.href;
// https://example.com/users

client.to('https://other.org', ['path', 'query']).url.href;
// https://example.com
```

Omitting the selection or passing `true` selects all components.
Passing `false` or an empty array selects no components.

Use `.root(url)` to replace only the root.

```ts
client.root('http://localhost:3000').url.href;
// http://localhost:3000/users?page=1
```

### Text Encoding

URL text can be supplied in encoded or plain form.

Encoded text is decoded before being stored. Plain text is stored
without interpreting percent-encoded sequences.

```ts
api.segments('a%2Fb', 'encoded').url.path; // /api/a%2Fb
api.segments('a%2Fb', 'plain').url.path;   // /api/a%252Fb
api.segments('a/b', 'plain').url.path;     // /api/a%2Fb
```

The default text encoding (`EluentTextEncoding`) depends on the method.

| Method | Default encoding |
| --- | --- |
| `.to(url, parts?, encoding?)` | `encoded` |
| `.root(url, encoding?)` | `encoded` |
| `.path(value, encoding?)` | `plain` |
| `.segments(value, encoding?)` | `plain` |

Malformed percent-encoded sequences and ill-formed Unicode strings
are rejected.

### URL Callbacks

The callback overload of `.to()` receives the current `EluentUrl` and
returns the URL for the derived client. The following example removes
the query without changing the root or path.

```ts
const users = eluent.to('https://api.example.com/users?page=1');

users.to(url => url.without(['query'])).url.href;
// https://api.example.com/users
```

See [URL Instances](#url-instances-eluenturl) for the complete URL
composition API.

---

## Query Parameters

Query parameters are ordered name-value pairs. Eluent preserves
multiple values for a name and allows parameters to be configured
independently of the root and path.

### Setting Parameters

Use `.param(name, value)` for an individual name or `.params(input)`
to configure several names together. Structured query input is plain
text; numbers and booleans are converted to strings.

```ts
const users = eluent.to('https://api.example.com/users');

users.param('page', 1).url.href;
// https://api.example.com/users?page=1

users.params({ page: 1, active: true }).url.href;
// https://api.example.com/users?page=1&active=true
```

Direct input replaces existing values for the supplied names while
retaining other parameters.

```ts
const paged = users.params({ page: 1, active: true });

paged.param('page', 2).url.href;
// https://api.example.com/users?page=2&active=true
```

### Multiple Values

Supply an array to configure repeated values for one name. Multiple
entries may also be supplied as an iterable of name-value pairs.

```ts
users.param('role', ['admin', 'editor']).url.href;
// https://api.example.com/users?role=admin&role=editor

users.params([
    ['role', 'admin'],
    ['role', 'editor']
]).url.href;
// https://api.example.com/users?role=admin&role=editor
```

### Removing Parameters

Use null to remove all values for a name through the direct methods.

```ts
paged.param('page', null).url.href;
// https://api.example.com/users?active=true
```

An undefined input preserves the first existing occurrence and removes
any remaining occurrences of that name. An empty array leaves that
name unchanged. These are part of the
shared [null and undefined semantics](#null-and-undefined) for
collection actions, including when a name has multiple values.

### Query Callbacks

The callback overload of `.params()` receives the current `EluentQuery`
and returns the query collection for the derived client. The following
example appends a value to the existing collection.

```ts
const admins = users.param('role', 'admin');

admins.params(query => query.add('role', 'editor')).url.href;
// https://api.example.com/users?role=admin&role=editor
```

The callback always receives a collection, even when no query
component exists. All [collection actions](#collection-actions) are
available through it.

### Query Components

An empty query component is distinct from an absent query component.
Configuring the query through `.param()` or `.params()` establishes
it even if the resulting collection is empty.

```ts
users.param('page', null).url.href;
// https://api.example.com/users?

users.to(url => url.without(['query'])).url.href;
// https://api.example.com/users
```

A raw query string can also replace the query component using `.to()`.

```ts
users.to('?search=Ada+Lovelace', ['query']).url.href;
// https://api.example.com/users?search=Ada+Lovelace
```

See [Query Collections](#query-collections-eluentquery) for query string
operations and serialization.

---

## Headers

Headers can be shared across clients or configured for a particular
request. They use the same ordered, multivalue collection model as
query parameters, with case-insensitive names.

### Setting Headers

Use `.header(name, value)` for an individual header or
`.headers(input)` for multiple headers.

```ts
const api = eluent
    .to('https://api.example.com')
    .headers({
        Accept: 'application/json',
        Authorization: 'Bearer token'
    });

const textApi = api.header('accept', 'text/plain');
```

The second client replaces the Accept header and retains Authorization.
The original client remains unchanged.

Arrays supply multiple values for a name; iterables supply multiple
entries.

```ts
api.header('X-Feature', ['search', 'export']);

api.headers([
    ['X-Feature', 'search'],
    ['X-Feature', 'export']
]);
```

### Removing Headers

Use null to remove all values for a header through the direct methods.

```ts
const anonymous = api.header('Authorization', null);
```

The same [null and undefined semantics](#null-and-undefined) apply to
headers and query parameters.

### Header Callbacks

The callback overload of `.headers()` receives the current
`EluentHeaders` and returns the header collection for the derived
client. Any collection operation can be used within the callback.

```ts
const searchApi = api.header('X-Feature', 'search');

const exportApi = searchApi.headers(headers =>
    headers.add('X-Feature', 'export')
);
```

Headers are converted to native `Headers` during request execution.
See [Header Collections](#header-collections-eluentheaders) for
normalization, validation and native conversion.

---

## Response Handling

Response handlers define how an Eluent client interprets HTTP responses
and exceptions. They are part of the client's configuration and are
inherited by derived clients.

A named handler selects a response, resolves it into a value and
assigns a name to that result. TypeScript infers a discriminated union
from those names and resolver return types. Because handlers are
composable, they can be shared across requests or defined for specific
operations.

```ts
const fetchUser = eluent
    .to('https://api.example.com/users/123')
    .on('available', 200, ({ body }) => body.json())
    .on('missing', 404, () => null)
    .else('unexpected', ({ status }) => status);

const result = await fetchUser.get();

switch (result.name) {
    case 'available':
        console.log(result.data);
        break;
    case 'missing':
        console.log('User not found');
        break;
    case 'unexpected':
        console.log('Unexpected status:', result.data);
        break;
}
```

Eluent provides four ways to configure response handling:

| Method | Purpose |
| --- | --- |
| `.on()` | Resolve responses matching a status selector |
| `.else()` | Resolve unmatched responses |
| `.throw()` | Throw for matching or unmatched responses |
| `.catch()` | Resolve exceptions during request execution |

Without any matching handler or fallback, the request returns the
unnamed result described in [Request Results](#request-results).

### Response Handlers

Use `.on(name, status, resolver)` to register a named handler for one
or more HTTP statuses. A resolver receives the response context:
status, headers and body. Its return value becomes the result's
`data` property.

```ts
const document = eluent
    .to('https://api.example.com/document')
    .on('success', 200, ({ body }) => body.text());

const result = await document.get();

if (result.name === 'success')
    console.log(result.data); // string
```

Resolvers can be synchronous or asynchronous. Eluent awaits their
return values. For example:

```ts
const document = eluent
    .to('https://api.example.com/document')
    .on('success', 200, async ({ headers, body }) => ({
        contentType: headers.get('Content-Type'),
        text: await body.text()
    }));
```

Consuming the body inside a resolver also consumes the body exposed
by the result.

### Status Matching and Handler Order

A status selector can be a number, a string, or an array of numbers
and strings.

Strings can contain `x` or `X` to match any individual digit.

```ts
eluent.on('success', 200, ({ body }) => body.json());

eluent.on('success', '2xx', ({ status }) => status);

eluent.on('success', [200, 201, 202], ({ status }) => status);

eluent.on('failure', ['4xx', '5xx'], ({ status }) => status);
```

Matching applies to the entire status code.

Handlers are evaluated in registration order. The first matching
handler is selected, regardless of the specificity of its selector.

```ts
const client = eluent
    .on('empty', 204, () => null)
    .on('success', '2xx', ({ body }) => body.text());
```

A response with status 204 selects `empty`.
Other matching 2xx responses select `success`.

Registering a broader selector before a narrower one can make the
latter unreachable.

```ts
const client = eluent
    .on('success', '2xx', () => null)
    .on('ok', 200, ({ body }) => body.json()); // Unreachable
```

Result types are derived from registered handlers without considering
their reachability.

Handler names do not need to be unique.

### Fallback Handlers

Use `.else(name, resolver)` to configure a fallback handler.

The fallback is selected when no registered status handler matches
the response.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .on('missing', 404, () => null)
    .else('unexpected', ({ status }) => status);
```

Configuring another fallback replaces the previous one, including a throwing fallback.

When no fallback is configured, an unmatched response produces a
result with `name` and `handler` set to null and `data` set to
undefined.

### Throwing Handlers

Use `.throw(status)` to register a handler that throws when the
specified status matches.

```ts
const client = eluent
    .on('success', '2xx', ({ status }) => status)
    .throw('5xx');
```

Throwing handlers participate in the same registration order as
named response handlers.

Use `.throw()` without a status selector to configure a throwing
fallback. It replaces any previous fallback.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .on('missing', 404, () => null)
    .throw();
```

The default throwing handler throws an `EluentResponseError`
containing the response context.

A custom throwing resolver can be supplied.

```ts
eluent.throw(401, () => {
    throw new Error('Unauthorized');
});

eluent.throw(({ status }) => {
    throw new Error(`Unexpected status: ${status}`);
});
```

Throwing resolvers must return `never` or `Promise<never>` and do not
contribute variants to the result union.

### Exception Handling

Unlike `.else()`, which handles unmatched HTTP responses, `.catch()`
handles exceptions during request execution, including exceptions from
`.throw()` handlers. Use `.catch(name, resolver)` to resolve them.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .throw()
    .catch('failure', ({ error }) => error);
```

The exception resolver receives the thrown value, its origin, and any available response context. 
The thrown value is preserved without modification.

Response status, headers, and body may be undefined when an exception
occurs before a response is available.

```ts
eluent.catch('failure', ({ error, status }) => ({
    message: error instanceof Error
        ? error.message
        : String(error),
    status
}));
```
Configuring another exception handler replaces the previous one.

Without an exception handler, exceptions propagate to the caller.
Exceptions thrown by the exception resolver itself also propagate.
Configuration errors outside request execution and calling `execute()`
without a bound method are not handled by `catch()`.

#### Error Origins

The `origin` property identifies the operation during which an exception occurred. It is represented by `EluentErrorOrigin`, a discriminated union containing a `type` and an associated `value`.

| Type | Value |
| --- | --- |
| `body` | Original request body |
| `fetch` | Prepared `RequestInit` |
| `handler` | Selected response or throwing handler |
| `fallback` | Configured fallback or throwing handler |

Body preparation errors, including JSON serialization errors, have a `body` origin. Exceptions from the fetcher have a `fetch` origin.

Exceptions from response and throwing resolvers have a `handler` or `fallback` origin, depending on how the handler was selected.

```ts
const client = eluent.catch('failure', ({ error, origin }) => {
    if (origin.type === 'fetch') {
        console.log(origin.value.method);
    }

    return { error, origin };
});
```

Narrowing by `origin.type` determines the type of `origin.value`.

### Result Type Inference

The result union is inferred from the configured handlers and their resolver return types.

```ts
const fetchDocument = eluent
    .to('https://example.com/document')
    .on('success', 200, async ({ body }) => ({
        text: await body.text()
    }))
    .on('missing', 404, () => null)
    .else('unexpected', ({ status }) => status)
    .catch('failure', ({ error }) => error);

const result = await fetchDocument.get();

switch (result.name) {
    case 'success':
        result.data.text; // string
        break;
    case 'missing':
        result.data; // null
        break;
    case 'unexpected':
        result.data; // number
        break;
    case 'failure':
        result.data; // unknown
        break;
}
```

Asynchronous resolver return types are awaited when determining the
corresponding result's data type.

When multiple handlers share a name, narrowing by that name retains
the variants associated with that name.

```ts
const fetchDocument = eluent
    .to('https://example.com/document')
    .on('success', 200, ({ body }) => body.text())
    .on('success', 204, () => null)
    .throw();

const result = await fetchDocument.get();

result.data; // string | null
```

Without a configured fallback, the result union also includes the
unnamed response variant.

### Handler Objects

Named handlers can also be supplied as objects containing a name,
a selector, and a resolver.

```ts
import type { EluentExceptionContext } from 'eluent';

const missing = {
    name: 'missing',
    on: 404,
    resolver: () => null
} as const;

const unexpected = {
    name: 'unexpected',
    on: true,
    resolver: () => 'Unexpected response'
} as const;

const failure = {
    name: 'failure',
    on: false,
    resolver: ({ error }: EluentExceptionContext) => error
} as const;

const client = eluent
    .on(missing)
    .else(unexpected)
    .catch(failure);
```

The `on` property identifies the type of handler.

| Handler | Selector |
| --- | --- |
| Status | Status selector |
| Fallback | `true` |
| Exception | `false` |

---

## URL Instances (`EluentUrl`)

`EluentUrl` is the immutable URL representation used by Eluent clients.
URL instances can also be constructed, inspected and modified
independently of a client.

```ts
import { EluentUrl } from 'eluent';

const url = EluentUrl.empty
    .with('https://example.com/api', true, 'encoded')
    .withPath(['users'], 'plain', 'path', 'add')
    .withQuery({ page: 1 });

url.href; // https://example.com/api/users?page=1
```

URL instances can be supplied directly to a client. A client also
exposes its current URL through `client.url`. Use a URL callback
when deriving a client with more precise URL changes.

```ts
const client = eluent.to(url);

const revised = client.to(current =>
    current.withPath(['notes'], 'plain', 'path', 'reset')
);

revised.url.href; // https://example.com/notes?page=1
```

### URL Components

| Property | Description |
| --- | --- |
| `kind` | URL kind |
| `host` | Host |
| `port` | Optional port |
| `segments` | Decoded path segments |
| `slash` | Whether a trailing slash is present |
| `absolute` | Whether the URL has an absolute root |
| `root` | Serialized root |
| `path` | Serialized path |
| `address` | Serialized root and path |
| `query` | Query collection, when present |
| `querystring` | Serialized query, when present |
| `href` | Complete serialized URL |

```ts
url.absolute;    // true
url.root;        // https://example.com
url.path;        // /api/users
url.address;     // https://example.com/api/users
url.querystring; // page=1
url.href;        // https://example.com/api/users?page=1
```

### URL Operations

| Method | Description |
| --- | --- |
| `.with(url, parts, encoding?)` | Replaces selected components |
| `.without(parts)` | Removes selected components |
| `.withRoot(url, encoding?)` | Replaces the root |
| `.withPath(strings, encoding, format, action)` or `.withPath(url, action)` | Composes path segments |
| `.withSlash(value)` | Controls the trailing slash |
| `.withQuery(value, action?)` / `.withQuery(string, encoding, action?)` | Composes query entries |

All URL operations leave the original instance unchanged.

```ts
url.withRoot('http://localhost:3000', 'encoded').href;
// http://localhost:3000/api/users?page=1

url.without(['root']).href;
// /api/users?page=1

url.without(['query']).href;
// https://example.com/api/users
```

URL instances can represent absolute and relative addresses.
Whether a relative URL can be requested directly depends on the
configured fetcher and runtime.

### Path Composition

The `withPath()` method accepts arrays of strings, native URLs, or
`EluentUrl` instances. The `add` action appends segments and `reset`
replaces the existing segments.

String arrays require an explicit encoding and format
(`EluentPathFormat`). The `path` format splits strings at slash
delimiters and omits empty segments. The `segments` format treats each
string as an individual segment, preserving empty strings.

```ts
url.withPath(['123'], 'plain', 'path', 'add').href;
// https://example.com/api/users/123?page=1

url.withPath(['notes'], 'plain', 'path', 'reset').href;
// https://example.com/notes?page=1

url.withPath(['a/b'], 'plain', 'segments', 'reset').href;
// https://example.com/a%2Fb?page=1

url.withPath(['a', '', 'b'], 'plain', 'segments', 'reset').href;
// https://example.com/a//b?page=1
```

When supplying a URL instance, only the action is required. Existing
segments are preserved, including empty segments.

```ts
const target = new URL('https://other.org/notes//123');

url.withPath(target, 'reset').href;
// https://example.com/notes//123?page=1
```

Appending one or more segments or replacing segments clears the trailing
slash. Appending no segments leaves the URL unchanged. Use `with()` with
the path component selected to replace the complete path, including its
trailing slash.

### Query Composition

The `withQuery()` method accepts structured input, query collections,
URLs, or raw query strings.

The default action is `reset`, which rebuilds the query collection.
Use `add`, `set` or `replace` for other modifications, as described in
[Collection Actions](#collection-actions).

```ts
url.withQuery({ limit: 10 }, 'add').href;
// https://example.com/api/users?page=1&limit=10

url.withQuery({ limit: 10 }).href;
// https://example.com/api/users?limit=10
```

Raw query strings require an explicit text encoding.

```ts
url.withQuery('search=hello+world', 'encoded', 'reset').href;
// https://example.com/api/users?search=hello+world

url.withQuery('search=hello+world', 'plain', 'reset').href;
// https://example.com/api/users?search=hello%2Bworld
```

For query string encoding and parsing rules, see
[Query String Composition](#query-string-composition).

Composing query input establishes a query component even when the
supplied input contains no entries.

```ts
url.withQuery(EluentQuery.empty).href;
// https://example.com/api/users?

url.without(['query']).href;
// https://example.com/api/users
```

Replacing a query with an empty collection is distinct from removing
the query component.

---

## Collections (`EluentCollection`)

Query parameters and headers share an immutable collection model that
preserves entry order and repeated names. The same actions govern how
values are appended, overwritten, preserved or removed, whether used
independently or through a client.

`EluentQuery` and `EluentHeaders` extend `EluentCollection`.

### Entries and Ordering

Both query and header collections can be constructed and composed
independently of a client.

```ts
import { EluentQuery } from 'eluent';

const query = EluentQuery.empty
    .add('tag', 'typescript')
    .add('page', 1)
    .add('tag', 'http');
```

Collections are iterable. Iteration preserves entry order and
duplicate names.

```ts
[...query];

// [
//     ['tag', 'typescript'],
//     ['page', '1'],
//     ['tag', 'http']
// ]
```

### Collection Inputs

Actions accept either a single name with its values, an object, or an
iterable of name-value pairs.

```ts
query.add('tag', 'fetch');
query.add('tag', ['fetch']);

query.add({ tag: ['fetch', 'rest'], page: 2 });

query.add([
    ['tag', 'fetch'],
    ['page', 2],
    ['tag', 'rest']
]);
```

A scalar is shorthand for a one-element array. Strings, numbers and
booleans are accepted; stored values are strings. Null and undefined
are instructions whose meaning depends on the action, not stored values.

### Collection Actions

Collections support four actions, each accepting a name and values,
an object, or an iterable of name-value pairs.

| Action | Description |
| --- | --- |
| `add` | Appends supplied entries |
| `set` | Modifies corresponding occurrences of supplied names, appending additional defined values |
| `replace` | Modifies corresponding occurrences, appends additional defined values and removes remaining occurrences of supplied names |
| `reset` | Rebuilds the entire collection from supplied entries |

```ts
const query = EluentQuery.empty.add({ tag: ['typescript', 'http'], page: 1 });

query.add('tag', 'fetch').toQueryString();
// tag=typescript&tag=http&page=1&tag=fetch

query.set('tag', 'fetch').toQueryString();
// tag=fetch&tag=http&page=1

query.replace('tag', 'fetch').toQueryString();
// tag=fetch&page=1

query.reset('tag', 'fetch').toQueryString();
// tag=fetch
```

All operations leave the original collection unchanged. The action
can also be supplied explicitly through `apply(input, action)` or
`apply(name, values, action)`.

### Null and Undefined

For `set` and `replace`, supplied values are applied to existing
occurrences of each name in order. Undefined keeps the corresponding
occurrence; null removes it.

| Input | `add` | `set` | `replace` | `reset` |
| --- | --- | --- | --- | --- |
| String, number, boolean | Append | Overwrite or append | Overwrite or append | Include |
| `undefined` | Omit | Preserve occurrence | Preserve occurrence | Omit |
| `null` | Omit | Remove occurrence | Remove occurrence | Omit |
| Empty array | No entries added | No change for name | No change for name | No entries for name |

When the supplied values are exhausted, `set` keeps remaining
occurrences, whereas `replace` removes them for a name with nonempty
input. Extra defined values are appended in input order; extra null
or undefined values are omitted.

```ts
const query = EluentQuery.empty.add('sort', ['name', 'date', 'price', 'rating']);

query.set('sort', [undefined, null, 'title']).toQueryString();
// sort=name&sort=title&sort=rating

query.replace('sort', [undefined, null, 'title']).toQueryString();
// sort=name&sort=title
```

A single undefined preserves only the first occurrence under
`replace`, not all occurrences. An empty array supplies no values
for that name.

```ts
query.replace('sort', undefined).toQueryString(); // sort=name
query.replace('sort', null).toQueryString();      // ''
query.replace('sort', []).toQueryString();        // sort=name&sort=date&sort=price&sort=rating
```

The reset action starts with an empty collection, so an empty input
clears the entire collection.

```ts
query.apply({}, 'reset').size; // 0
```

These rules apply to direct client configuration too, because
`.param()`, `.params(input)`, `.header()` and `.headers(input)`
use `replace`.

### Skip and Limit

Collection operations can address individual occurrences or ranges
of occurrences of a particular name.

Skip values are zero-based and relative to entries matching the supplied
name, rather than their positions within the collection.

A limit specifies how many occurrences to inspect after skipping.
An omitted limit includes all remaining occurrences. For `has()` and
`remove()`, the window is selected by name before filtering by value.

```ts
const query = EluentQuery.empty
    .add('tag', 'typescript')
    .add('page', 1)
    .add('tag', 'http');

query.get('tag', 1);       // 'http'
query.getAll('tag', 0, 1); // ['typescript']
```

### Accessing Entries

| Method | Description |
| --- | --- |
| `.has(name, value?, skip?, limit?)` | Whether a matching entry exists |
| `.count(name, skip?)` | Number of occurrences of the name |
| `.get(name, skip?)` | Value at the specified occurrence |
| `.getAll(name, skip?, limit?)` | Values within the selected range |
| `size` | Total number of entries |
| `.keys()` | Iterator over entry names |
| `.values()` | Iterator over entry values |
| `.entries()` | Iterator over name-value pairs |

```ts
query.has('tag');               // true
query.has('tag', 'typescript'); // true
query.has('tag', 'javascript'); // false
query.count('tag');             // 2
query.get('tag');               // 'typescript'
query.get('missing');           // undefined
query.getAll('tag');            // ['typescript', 'http']
```

Names and supplied values are normalized according to the collection
type before matching.

### Removal

Use `.remove(name, value?, skip?, limit?)` to remove occurrences
of a name. Omit the value to remove any value in the selected range.

```ts
const query = EluentQuery.empty.add('tag', [
    'typescript',
    'http',
    'typescript',
    'fetch'
]);

query.remove('tag').toQueryString();
// Empty query

query.remove('tag', 'typescript').toQueryString();
// tag=http&tag=fetch

query.remove('tag', undefined, 1, 2).toQueryString();
// tag=typescript&tag=fetch
```

When a value is supplied, only occurrences with that value within
the selected range are removed.

The range is determined independently of the value condition.

```ts
query.remove('tag', 'typescript', 1, 2).toQueryString();
// tag=typescript&tag=http&tag=fetch
```

---

## Query Collections (`EluentQuery`)

`EluentQuery` extends the [shared collection model](#collections-eluentcollection)
with query-specific normalization, parsing and serialization. It
can be used independently, passed as client input, or manipulated
through a query callback.

### Names and Values

Names and values are case-sensitive. Structured input is plain text,
so percent-encoded sequences and plus signs are treated literally.

```ts
import { EluentQuery } from 'eluent';

const query = EluentQuery.empty.add('search', 'a+b');

query.get('search');    // 'a+b'
query.toQueryString(); // search=a%2Bb
```

### Query String Composition

Raw query strings can be composed using the same four collection
actions.

| Method | Action |
| --- | --- |
| `.addQueryString(query, encoding)` | Add |
| `.setQueryString(query, encoding)` | Set |
| `.replaceQueryString(query, encoding)` | Replace |
| `.resetQueryString(query, encoding)` | Reset |
| `.applyQueryString(query, encoding, action)` | Explicit action |

An explicit text encoding is required. Encoded text decodes percent
escapes and interprets plus signs as spaces. Plain text preserves
both literally.

```ts
EluentQuery.empty.addQueryString('search=hello+world', 'encoded')
    .toQueryString(); // search=hello+world

EluentQuery.empty.addQueryString('search=hello+world', 'plain')
    .toQueryString(); // search=hello%2Bworld
```

An optional leading question mark is accepted. Entries are separated
by ampersands, and names and values by the first equals sign.
Entries without an equals sign have an empty value; empty entries
are omitted.

```ts
EluentQuery.empty.addQueryString('?active&search=a=b', 'plain')
    .toQueryString(); // active=&search=a%3Db
```

### Serialization and Native Interoperability

Use `.toQueryString()` or `.toString()` to serialize a query without
a leading question mark. `.toURLSearchParams()` returns an independent
native collection.

```ts
const query = EluentQuery.empty.add({ search: 'hello world', page: 1 });

query.toQueryString(); // search=hello+world&page=1
query.toString();      // search=hello+world&page=1

const params = query.toURLSearchParams();
params.set('page', '2');

query.get('page'); // '1'
```

A query collection can also be used to create a form-encoded body.

```ts
await eluent
    .to('https://api.example.com/form')
    .post(query.toURLSearchParams());
```

### Client Query Integration

Direct collection input replaces the names supplied by that
collection. Returning a collection from a callback replaces the
entire query.

```ts
const users = eluent.to('https://api.example.com/users?page=1');

const query = EluentQuery.empty.add('active', true);

users.params(query).url.href;
// https://api.example.com/users?page=1&active=true

users.params(() => query).url.href;
// https://api.example.com/users?active=true
```

---

## Header Collections (`EluentHeaders`)

`EluentHeaders` extends the [shared collection model](#collections-eluentcollection)
with header-specific normalization and conversion to native
`Headers` instances.

### Header Normalization

Header names are case-insensitive, normalized to lowercase, and must be valid HTTP tokens.

Leading and trailing HTTP whitespace (space, tab, carriage return and line feed) is removed from header values. The resulting values must be representable as byte strings and cannot contain null characters, carriage returns or line feeds.

Invalid names or values throw a `TypeError` during composition.

```ts
import { EluentHeaders } from 'eluent';

const headers = EluentHeaders.empty.add({
    Accept: ' application/json ',
    'X-Feature': ['search', 'export']
});

headers.get('ACCEPT');       // 'application/json'
headers.getAll('X-Feature'); // ['search', 'export']
```

### Native Interoperability

Use `.toHeaders()` to obtain an independent native `Headers`
instance. Native validation and combination rules apply on
conversion.

```ts
const native = headers.toHeaders();

native.set('Accept', 'text/plain');

headers.get('Accept'); // 'application/json'
```

### Client Header Integration

Supply a header collection directly to replace the supplied names,
or return it from a callback to replace the entire collection.

```ts
const api = eluent
    .to('https://api.example.com')
    .header('Authorization', 'Bearer token');

const configured = api.headers(headers);
const replaced = api.headers(() => headers);
```

The configured client retains Authorization; the replaced client
has only the headers in the returned collection.
