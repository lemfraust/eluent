# eluent

An immutable, composable HTTP client for TypeScript with declarative
response handlers and discriminated union results.

---

## Usage

```ts
import { eluent } from 'eluent';

const api = eluent
    .to('https://api.example.com')
    .header('Authorization', 'Bearer token');

const fetchUsers = api
    .path('users')
    .param('limit', 10)
    .on('success', 200, ({ body }) => body.json())
    .on('unauthorized', 401, () => null)
    .else('unexpected', ({ status }) => status);

const result = await fetchUsers.get();

switch (result.name) {
    case 'success':
        console.log(result.data);
        break;
    case 'unauthorized':
        console.log('Unauthorized');
        break;
    case 'unexpected':
        console.log('Unexpected status:', result.data);
        break;
}
```

Eluent composes request configuration and response handlers into reusable client instances.

Response handlers determine how responses are resolved and
which variants are included in the resulting discriminated union.

Non-successful HTTP responses do not throw unless explicitly configured to do so.

## Composition

Client instances are immutable. Configuration methods return
derived instances without modifying the original.

```ts
const api = eluent
    .to('https://api.example.com')
    .header('Accept', 'application/json');

const users = api.path('users');

const fetchUsers = users
    .on('success', 200, ({ body }) => body.json());

const createUser = users
    .on('created', 201, ({ body }) => body.json())
    .on('conflict', 409, () => null);


await fetchUsers.get();

await createUser.post({ name: 'Ada' });
```

Derived instances retain the configuration of their originating
instance. Request configuration and response handling can be
composed independently.

Configuration can also be supplied for a single request.

```ts
await fetchUsers.param('limit', 10).get();

await fetchUsers.param('limit', 20).get();
```

Neither request modifies `fetchUsers`.

## URLs

Eluent provides explicit and predictable URL composition
without relying on relative URL resolution rules.

A URL is represented as three independently controlled
components: `root`, `path`, and `query`.

The `root` contains the scheme, host, and optional port.
The `path` contains an ordered sequence of segments and an
optional trailing slash.
The `query` contains an ordered collection of name-value pairs.

Each component can be manipulated independently without
implicitly modifying the others.

### Component Selection

Use `.to(url)` to replace the entire URL, or supply a
selection of components to replace.

```ts
const client = eluent.to('https://example.com/users?page=1');

const target = 'https://other.org/posts?page=2';

client.to(target);
// https://other.org/posts?page=2

client.to(target, ['root']);
// https://other.org/users?page=1

client.to(target, ['path']);
// https://example.com/posts?page=1

client.to(target, ['root', 'query']);
// https://other.org/users?page=2

client.to(target, ['path', 'query']);
// https://example.com/posts?page=2
```

Components not selected for replacement retain their existing
values. Selected components that are absent from the supplied
URL are cleared.

```ts
client.to('https://other.org', ['query']);
// https://example.com/users

client.to('https://other.org', ['path']);
// https://example.com?page=1

client.to('https://other.org', ['path', 'query']);
// https://example.com
```

Omitting the selection or explicitly passing `true` selects all components.
Passing `false` or an empty array selects no components.

### Paths and Segments

Use `.path(value)` to append slash-delimited path components,
and `.segments(value)` to append individual path segments.

Both accept a string or an array of strings.

```ts
const api = eluent.to('https://example.com/api');

api.path('users/123');
api.path(['users', '123']);
api.path(['users/123']);

// All produce https://example.com/api/users/123
```

Unlike `path`, `segments` treats each supplied string as an
individual segment.

```ts
api.path('a/b');     // https://example.com/api/a/b
api.segments('a/b'); // https://example.com/api/a%2Fb
```

Empty segments are omitted.
Dot segments (`.` and `..`) are not supported.

### Trailing Slash

The trailing slash is controlled independently of the path
segments. Appending path components does not preserve trailing
slashes from the supplied strings.

Use `.slash()` to explicitly enable or disable the trailing
slash. Omitting the argument is equivalent to passing `true`.

```ts
api.path('users/');
// https://example.com/api/users

api.path('users').slash();
// https://example.com/api/users/

api.path('users').slash(true).slash(false);
// https://example.com/api/users
```

Appending nonempty segments clears an existing trailing slash.

```ts
api.path('users').slash().path('123');
// https://example.com/api/users/123
```

### Text Encoding

URL text can be supplied in encoded or plain form.

Encoded text is decoded before being stored.
Plain text is stored without interpreting percent-encoded
sequences.

```ts
api.segments('a%2Fb', 'encoded'); // /api/a%2Fb
api.segments('a%2Fb', 'plain');   // /api/a%252Fb
api.segments('a/b', 'plain');     // /api/a%2Fb
```

The default text type depends on the method.

| Method | Default text type |
| --- | --- |
| `.to(url, parts?, input?)` | `encoded` |
| `.root(url, input?)` | `encoded` |
| `.path(value, input?)` | `plain` |
| `.segments(value, input?)` | `plain` |

Malformed percent-encoded sequences and ill-formed Unicode
strings are rejected.

## Query Parameters and Headers

Query parameters and headers are ordered, additive collections
of name-value pairs.

Use `.param(name, value)` and `.header(name, value)` to add
values for an individual name.

Use `.params(values)` and `.headers(values)` to add multiple
entries.

```ts
const client = eluent
    .to('https://example.com/users')
    .param('page', 1)
    .param('active', true)
    .header('Accept', 'application/json');
```

Values can be strings, numbers, booleans, undefined, or arrays
of these values.

Numbers and booleans are converted to strings.
Undefined values are omitted.

Multiple entries can be supplied as an object or an iterable
of name-value pairs.

```ts
client.params({
    search: 'Ada',
    role: ['admin', 'editor'],
    department: undefined
});

client.headers([
    ['X-Feature', 'search'],
    ['X-Feature', 'export']
]);
```

Adding values for an existing name does not replace its
previous values.

### Query Parameters

Query names and values are case-sensitive.

Structured query input is always interpreted as plain text.
Query strings are serialized using `URLSearchParams`.

```ts
const users = eluent.to('https://example.com/users');

users
    .param('search', 'Ada Lovelace')
    .param('role', 'admin')
    .param('role', 'editor');

// https://example.com/users?search=Ada+Lovelace&role=admin&role=editor
```

Raw query strings can be supplied through `.to()` by selecting
the query component.

```ts
users.to('?search=Ada+Lovelace', ['query']);
```

Unlike `param` and `params`, selecting the query component
with `to` replaces the existing query.

An absent query and an empty query are distinct components.

```ts
eluent.to('https://example.com');
eluent.to('https://example.com?');
```

### Headers

Header names are case-insensitive and normalized to lowercase.
Leading and trailing HTTP whitespace is removed from values.

```ts
const client = eluent
    .header('Accept', 'application/json')
    .header('accept', 'text/plain');
```

Both values are retained in the header collection.

Headers are converted to a native `Headers` instance when
constructing a request. Native header validation and combination
rules apply at that point.

## Requests

Requests are executed using the configured fetcher.

| Method | HTTP method |
| --- | --- |
| `.get(signal?)` | GET |
| `.head(signal?)` | HEAD |
| `.post(body?, signal?)` | POST |
| `.put(body?, signal?)` | PUT |
| `.patch(body?, signal?)` | PATCH |
| `.delete(body?, signal?)` | DELETE |

Use `.request(method, body?, signal?)` to specify an arbitrary
HTTP method.

```ts
const user = eluent.to('https://example.com/users/123');

await user.get();
await user.patch({ active: true });
await user.request('OPTIONS');
```

An `AbortSignal` can be supplied to an individual request.

```ts
const controller = new AbortController();

await user.get(controller.signal);
```

### Bodies

Request bodies can be native `BodyInit` values or
JSON-serializable values.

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

JSON serialization sets the `Content-Type` header to
`application/json` when no content type has been configured.

An explicitly configured content type is retained.

Strings are passed directly rather than JSON-serialized.
An undefined body is omitted, while null is serialized
as the JSON value `null`.

Readable streams are passed with `duplex` set to `half`.

Native body restrictions apply when using the native fetcher.

### Configuration

Request options correspond to their respective `RequestInit`
properties.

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

### Fetchers

The default fetcher uses the native `fetch` function.

Use `.fetcher(value)` to configure an alternative fetcher.

A fetcher receives the serialized URL and request options
and returns a promise resolving to a `Response`.

```ts
const client = eluent.fetcher(async (input, init) => {
    console.log(init?.method, input);

    return fetch(input, init);
});
```

Fetchers can also return synthetic responses.

```ts
const mock = eluent.fetcher(async () =>
    new Response('Hello', { status: 200 })
);

const result = await mock
    .to('https://example.com')
    .on('success', 200, ({ body }) => body.text())
    .get();
```

## Response Handling

Response handlers select and resolve responses according
to their HTTP status.

Use `.on(name, status, resolver)` to register a named handler.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .on('missing', 404, () => null);
```

Handlers are evaluated in registration order.
The first matching handler is selected, regardless of
the specificity of its status selector.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', '2xx', () => null)
    .on('ok', 200, ({ body }) => body.json()); // Unreachable
```

The `ok` handler is never selected because every response
with status 200 also matches the preceding `2xx` handler.

Result types are derived from registered handlers without
considering their reachability. Consequently, `ok` remains
a variant of the result union.

### Status Matching

A status selector can be a number, a string, or an array
of numbers and strings.

Strings can contain `x` or `X` to match any individual digit.

```ts
eluent.on('success', 200, ({ body }) => body.json());

eluent.on('success', '2xx', ({ status }) => status);

eluent.on('success', [200, 201, 202], ({ status }) => status);

eluent.on('failure', ['4xx', '5xx'], ({ status }) => status);
```

Matching applies to the entire status code.

Overlapping selectors are resolved according to registration
order.

```ts
const client = eluent
    .on('empty', 204, () => null)
    .on('success', '2xx', ({ body }) => body.text());
```

A response with status 204 selects `empty`.
Other matching 2xx responses select `success`.

Handler names do not need to be unique.

```ts
const client = eluent
    .on('success', 200, ({ body }) => body.text())
    .on('success', 204, () => null);
```

### Resolvers

A response resolver receives a context containing the
response status, headers, and body.

Resolvers can return synchronous or asynchronous values.
The resolved value becomes the result's `data` property.

```ts
eluent.on('success', 200, async ({ headers, body }) => ({    
    contentType: headers.get('Content-Type'),
    text: await body.text()
}));
```

Response bodies expose the native `Body` interface.

```ts
const fetchDocument = api
    .path('document')
    .on('success', 200, ({ body }) => body.text());

const fetchImage = api
    .path('image')
    .on('success', 200, ({ body }) => body.arrayBuffer());

const deleteUser = api
    .path('users/123')
    .on('success', 204, () => undefined);
```

Native body consumption rules apply. Consuming the body within
a resolver also consumes the body exposed by the result.

### Fallbacks

Use `.else(name, resolver)` to configure a fallback handler.

The fallback is selected when no registered status handler
matches the response.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .on('missing', 404, () => null)
    .else('unexpected', ({ status }) => status);
```

Configuring another fallback replaces the previous one.

When no fallback is configured, an unmatched response
produces a result with `name` and `handler` set to null
and `data` set to undefined.

### Throwing Handlers

Use `.throw(status)` to register a handler that throws
when the specified status matches.

```ts
const client = eluent
    .on('success', '2xx', ({ status }) => status)
    .throw('5xx');
```

Throwing handlers participate in the same registration
order as named response handlers.

Use `.throw()` without a status selector to configure
a throwing fallback.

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

Throwing resolvers must return `never` or `Promise<never>`.

Throwing handlers do not contribute variants to the
result union.

### Exceptions

Use `.catch(name, resolver)` to resolve exceptions that
occur during request execution.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .throw()
    .catch('failure', ({ error }) => error);
```

The exception resolver receives the thrown value and any
available response context.

Response status, headers, and body may be undefined when
an exception occurs before a response is available.

```ts
eluent.catch('failure', ({ error, status }) => ({
    message: error instanceof Error
        ? error.message
        : String(error),
    status
}));
```

Exceptions can originate from request construction, the
fetcher, response resolvers, or throwing handlers.

Configuring another exception handler replaces the previous one.

Without an exception handler, exceptions propagate to the caller.
Exceptions thrown by the exception resolver itself also propagate.

### Handler Objects

Named handlers can also be supplied as objects.

```ts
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

const client = eluent
    .on(missing)
    .else(unexpected);
```

Handler objects contain a name, a selector, and a resolver.

Status handlers use a status selector.
Fallback handlers use `true`.
Exception handlers use `false`.

### Results

Requests return a discriminated union derived from the
configured response handlers.

Each result contains the following properties:

| Property | Description |
| --- | --- |
| `name` | Name of the selected handler, or null |
| `handler` | Selected handler, or null |
| `status` | HTTP response status, when available |
| `headers` | Response headers, when available |
| `body` | Response body, when available |
| `data` | Resolved handler value |

The `name` property discriminates between result variants.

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

Asynchronous resolver return types are awaited when determining
the corresponding result's data type.

When multiple handlers share a name, narrowing by that name
retains the variants associated with that name.

```ts
const fetchDocument = eluent
    .to('https://example.com/document')
    .on('success', 200, ({ body }) => body.text())
    .on('success', 204, () => null)
    .throw();

const result = await fetchDocument.get();

result.data; // string | null
```

Without a configured fallback, the result union also includes
the unnamed response variant.

## Collections

`EluentQuery` and `EluentHeaders` extend `EluentCollection`,
an immutable, ordered collection of name-value pairs.

Both can be constructed and composed independently of a client.

### Entries

Use `.add(name, value)` to append values for an individual name.

Use `.add(values)` to append entries from an object or iterable.

```ts
import { EluentQuery } from 'eluent';

const query = EluentQuery.empty
    .add('tag', 'typescript')
    .add('page', 1)
    .add('tag', 'http');
```

Collection operations leave the original collection unchanged.

### Access

| Method | Description |
| --- | --- |
| `.has(name)` | Whether the name has any entries |
| `.count(name)` | Number of entries with the name |
| `.get(name, offset?)` | Value at the specified matching offset |
| `.getAll(name, offset?, count?)` | Matching values within the specified range |
| `.keys()` | Iterator over entry names |
| `.values()` | Iterator over entry values |
| `.entries()` | Iterator over name-value pairs |

Offsets are relative to entries matching the supplied name.

```ts
query.has('tag');       // true
query.count('tag');     // 2
query.get('tag');       // 'typescript'
query.get('tag', 1);    // 'http'
query.get('missing');   // undefined
query.getAll('tag');    // ['typescript', 'http']
query.getAll('tag', 1); // ['http']
```

Collections are iterable.
Iteration preserves entry order and duplicate names.

```ts
[...query];

// [
//     ['tag', 'typescript'],
//     ['page', '1'],
//     ['tag', 'http']
// ]
```

### Queries

`EluentQuery` represents a collection of query parameters.

Use `.toQueryString()` or `.toString()` to obtain the
serialized query string without a leading question mark.

```ts
const query = EluentQuery.empty.add({
    search: 'hello world',
    page: 1
});

query.toQueryString(); // search=hello+world&page=1
query.toString();      // search=hello+world&page=1
```

Use `.toURLSearchParams()` to obtain a native
`URLSearchParams` instance.

The returned instance is independent of the original collection.

```ts
const params = query.toURLSearchParams();

params.set('page', '2');

query.get('page'); // '1'
```

Query collections can be supplied directly to a client.

```ts
const search = eluent
    .to('https://example.com/search')
    .params(query);
```

They can also be used to construct form-encoded request bodies.

```ts
const form = EluentQuery.empty.add({
    name: 'Ada',
    active: true
});

await eluent
    .to('https://example.com/form')
    .post(form.toURLSearchParams());
```

### Headers

`EluentHeaders` represents a collection of HTTP headers.

```ts
import { EluentHeaders } from 'eluent';

const headers = EluentHeaders.empty.add({
    Accept: 'application/json',
    'X-Feature': ['search', 'export']
});

headers.get('ACCEPT'); // 'application/json'
```

Use `.toHeaders()` to obtain a native `Headers` instance.

The returned instance is independent of the original collection.

```ts
const native = headers.toHeaders();

native.set('Accept', 'text/plain');

headers.get('Accept'); // 'application/json'
```

Header collections can be supplied directly to a client.

```ts
const api = eluent
    .to('https://api.example.com')
    .headers(headers);
```

## URL Instances

`EluentUrl` represents an immutable URL independently
of a client.

```ts
import { EluentUrl } from 'eluent';

const url = EluentUrl.empty
    .with('https://example.com/api', true, 'encoded')
    .withPath(['users'], 'plain')
    .withQuery({ page: 1 });

url.href; // https://example.com/api/users?page=1
```

URL instances can be supplied directly to a client.

```ts
const client = eluent.to(url);
```

### Components

| Property | Description |
| --- | --- |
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

### Operations

| Method | Description |
| --- | --- |
| `.with(url, parts, input?)` | Replaces selected components |
| `.without(parts)` | Removes selected components |
| `.withRoot(url, input?)` | Replaces the root |
| `.withPath(value, input?)` | Appends slash-delimited path components |
| `.withSegments(value, input?)` | Appends individual path segments |
| `.withSlash(value)` | Controls the trailing slash |
| `.withQuery(value, input?)` | Appends query entries |

All URL operations leave the original instance unchanged.

```ts
const local = url.withRoot('http://localhost:3000', 'encoded');

const relative = url.without(['root']);

const unfiltered = url.without(['query']);
```

URL instances can represent absolute and relative addresses.

Whether a relative URL can be requested directly depends
on the configured fetcher and runtime.

### Query Strings

Query entries can be appended from structured input,
query collections, URLs, or raw query strings.

Raw query strings require a text type.

```ts
url.withQuery('search=hello+world', 'encoded');
url.withQuery('search=hello+world', 'plain');
```

In encoded query strings, plus signs represent spaces and
percent-encoded sequences are decoded.

In plain query strings, plus signs and percent-encoded
sequences are interpreted literally.

An optional leading question mark is accepted.

```ts
url.withQuery('?active=true', 'encoded');
```

Query strings are split into entries at ampersands and
into names and values at the first equals sign.

Entries without an equals sign have an empty value.
Empty entries are omitted.

```ts
const query = EluentUrl.empty
    .withQuery('active&search=a=b', 'plain');

query.querystring; // active=&search=a%3Db
```

Adding query input establishes a query component even
when the supplied input contains no entries.

Removing the query component is distinct from replacing
it with an empty query.
