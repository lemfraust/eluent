# eluent

An immutable, composable HTTP client for TypeScript with declarative
response handlers and discriminated union results.

---

## Usage

Eluent can be used directly to make HTTP requests or composed into
reusable clients with declarative response handling.

### Basic Requests

```ts
import { eluent } from 'eluent';

await eluent.to('https://api.example.com/users').get();
```

### Reusable Clients

Compose shared configuration into independent clients.

```ts
const api = eluent
    .to('https://api.example.com')
    .header('Authorization', 'Bearer token');

const users = api.path('users');
const posts = api.path('posts');

const userResult = await users.get();
const postResult = await posts.get();
const created = await posts.post({ title: 'Hello, world!' });

if (userResult.status === 200)
    console.log(await userResult.body.json());

if (postResult.status === 200)
    console.log(await postResult.body.json());

if (created.status === 201)
    console.log(await created.body.json());
```

### Response Resolution

Compose response handling alongside request configuration.

```ts
const jsonApi = api.on('success', [200, 201], ({ body }) => body.json());

const result = await jsonApi.path('users').get();

if (result.name === 'success')
    console.log(result.data);
```

### Reusable Operations

Compose the HTTP method and response handlers into a reusable operation.

```ts
const createPost = posts
    .method('POST')
    .on('created', 201, ({ body }) => body.json())
    .on('conflict', 409, () => null)
    .else('unexpected', ({ status }) => status);

const result = await createPost.execute({ title: 'Hello, world!' });

switch (result.name) {
    case 'created':
        console.log(result.data);
        break;
    case 'conflict':
        console.log('Post already exists');
        break;
    case 'unexpected':
        console.log('Unexpected status:', result.data);
        break;
}
```

### Throwing on Unmatched Responses

Eluent does not throw on HTTP status codes by default. A throwing
fallback provides the familiar success-or-throw pattern.

```ts
const jsonApi = api
    .on('success', '2xx', ({ body }) => body.json())
    .throw();

const { data } = await jsonApi.path('users').get();
```

## Contents

- [Composition](#composition)
  - [Configuration Callbacks](#configuration-callbacks)
- [Requests](#requests)
  - [Method Binding](#method-binding)
  - [Bodies](#bodies)
  - [Configuration](#configuration)
  - [Fetchers](#fetchers)
- [Response Handling](#response-handling)
  - [Status Matching](#status-matching)
  - [Resolvers](#resolvers)
  - [Fallbacks](#fallbacks)
  - [Throwing Handlers](#throwing-handlers)
  - [Exceptions](#exceptions)
  - [Handler Objects](#handler-objects)
  - [Results](#results)
- [URLs](#urls)
  - [Component Selection](#component-selection)
  - [Paths and Segments](#paths-and-segments)
  - [Trailing Slash](#trailing-slash)
  - [Text Encoding](#text-encoding)
- [Query Parameters and Headers](#query-parameters-and-headers)
  - [Query Parameters](#query-parameters)
  - [Headers](#headers)
- [URL Instances (`EluentUrl`)](#url-instances-eluenturl)
  - [Components](#components)
  - [Operations](#operations)
  - [Path Composition](#path-composition)
  - [Query Composition](#query-composition)
- [Collections (`EluentCollection`)](#collections-eluentcollection)
  - [Ranges](#ranges)
  - [Access](#access)
  - [Modification](#modification)
  - [Queries (`EluentQuery`)](#queries-eluentquery)
  - [Headers (`EluentHeaders`)](#headers-eluentheaders)

## Composition

Client instances are immutable. Configuration methods return derived
instances without modifying the original.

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
instance. Request configuration and response handling can be composed
independently.

Configuration can also be supplied for an individual request.

```ts
await fetchUsers.param('limit', 10).get();

await fetchUsers.param('limit', 20).get();
```

### Configuration Callbacks

The `to()`, `params()`, and `headers()` methods accept callbacks that
receive the current URL or collection and return its replacement.

```ts
const api = eluent
    .to('https://api.example.com/v1')
    .param('limit', 10)
    .header('Accept', 'application/json');

const client = api
    .to(url => url.withPath(['v2'], 'plain', 'reset'))
    .params(query => query.replace('limit', 50))
    .headers(headers => headers.replace('Accept', 'text/plain'));
```

Callbacks provide access to the underlying `EluentUrl`, `EluentQuery`,
and `EluentHeaders` instances and their respective operations.

When no query component exists, `params()` supplies an empty query
collection. Returning a query collection establishes the query component.

Direct collection input uses the `replace` action. Callbacks replace
the collection with their returned value, allowing any collection
operation to be used.

See [URL Instances](#url-instances-eluenturl) and
[Collections](#collections-eluentcollection) for the underlying APIs.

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

Use `.request(method, body?, signal?)` to specify an `EluentMethod` (one of the six methods above).

```ts
const user = eluent.to('https://example.com/users/123');

await user.get();
await user.patch({ active: true });
await user.request('PATCH', { active: true });
```

An `AbortSignal` can be supplied to an individual request.

```ts
const controller = new AbortController();

await user.get(controller.signal);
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

A method must be configured before `execute()` can be used.

Configuring another method replaces the previous one. Method binding
does not restrict the use of explicit request methods.

```ts
await fetchUsers.get();

await fetchUsers.method('HEAD').execute();
```

The configured method is used exclusively by `execute()`.

### Bodies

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

### Configuration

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

### Fetchers

The default fetcher uses the native `fetch` function.

Use `.fetcher(value)` to configure an alternative fetcher. A fetcher
receives the serialized URL and request options and returns a promise
resolving to a `Response`.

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

Use `.on(name, status, resolver)` to register a named response handler.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .on('missing', 404, () => null);
```

Handlers select responses according to their HTTP status and resolve
them into named result variants.

### Status Matching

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

### Resolvers

A response resolver receives a context containing the response status,
headers, and body.

Resolvers can return synchronous or asynchronous values. The resolved
value becomes the result's `data` property.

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

Native body consumption rules apply. Consuming the body within a
resolver also consumes the body exposed by the result.

### Fallbacks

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

Configuring another fallback replaces the previous one.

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
fallback.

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

### Exceptions

Use `.catch(name, resolver)` to resolve exceptions that occur during
request execution.

```ts
const fetchUser = eluent
    .to('https://example.com/users/123')
    .on('success', 200, ({ body }) => body.json())
    .throw()
    .catch('failure', ({ error }) => error);
```

The exception resolver receives the thrown value and any available
response context.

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

Exceptions can originate from request construction, the fetcher,
response resolvers, or throwing handlers.

Configuring another exception handler replaces the previous one.

Without an exception handler, exceptions propagate to the caller.
Exceptions thrown by the exception resolver itself also propagate.

### Handler Objects

Named handlers can also be supplied as objects containing a name,
a selector, and a resolver.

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

The `on` property identifies the type of handler.

| Handler | Selector |
| --- | --- |
| Status | Status selector |
| Fallback | `true` |
| Exception | `false` |

### Results

Requests return a discriminated union derived from the configured
response handlers.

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

## URLs

Eluent provides explicit and predictable URL composition without
relying on relative URL resolution rules.

A URL consists of three independently controlled components:

| Component | Description |
| --- | --- |
| `root` | Scheme, host, and optional port |
| `path` | Ordered segments and an optional trailing slash |
| `query` | Ordered collection of name-value pairs |

Each component can be manipulated independently without implicitly
modifying the others.

### Component Selection

Use `.to(url)` to replace the entire URL, or supply a selection of
components to replace.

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

Components not selected for replacement retain their existing values.
Selected components that are absent from the supplied URL are cleared.

```ts
client.to('https://other.org', ['query']);
// https://example.com/users

client.to('https://other.org', ['path', 'query']);
// https://example.com
```

Omitting the selection or passing `true` selects all components.
Passing `false` or an empty array selects no components.

Use `.root(url)` to replace only the root.

```ts
client.root('http://localhost:3000');
// http://localhost:3000/users?page=1
```

### Paths and Segments

Use `.path(value)` to append slash-delimited path components, and
`.segments(value)` to append individual path segments.

Both accept a string or an array of strings.

```ts
const api = eluent.to('https://example.com/api');

api.path('users/123');
api.path(['users', '123']);
api.path(['users/123']);

// All produce https://example.com/api/users/123
```

Unlike `path`, `segments` treats each supplied string as an individual
segment.

```ts
api.path('a/b');     // https://example.com/api/a/b
api.segments('a/b'); // https://example.com/api/a%2Fb
```

Empty segments are omitted.
Dot segments (`.` and `..`) are not supported.

### Trailing Slash

The trailing slash is controlled independently of the path segments.

Use `.slash()` to enable or disable the trailing slash. Omitting the
argument is equivalent to passing `true`.

```ts
api.path('users/');
// https://example.com/api/users

api.path('users').slash();
// https://example.com/api/users/

api.path('users').slash(false);
// https://example.com/api/users
```

Appending nonempty segments clears an existing trailing slash.

```ts
api.path('users').slash().path('123');
// https://example.com/api/users/123
```

### Text Encoding

URL text can be supplied in encoded or plain form.

Encoded text is decoded before being stored. Plain text is stored
without interpreting percent-encoded sequences.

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

Malformed percent-encoded sequences and ill-formed Unicode strings
are rejected.

## Query Parameters and Headers

Query parameters and headers are ordered collections of name-value
pairs that support duplicate names.

Use `.param(name, value)` and `.header(name, value)` to replace
values for an individual name. Use `.params(values)` and
`.headers(values)` to replace values for multiple names.

```ts
const client = eluent
    .to('https://example.com/users')
    .param('page', 1)
    .param('active', true)
    .header('Accept', 'application/json');

client.param('page', 2);
```

Multiple entries can be supplied as an object or an iterable of
name-value pairs.

```ts
client.params({
    search: 'Ada',
    role: ['admin', 'editor']
});

client.headers([
    ['X-Feature', 'search'],
    ['X-Feature', 'export']
]);
```

Direct input uses the collection `replace` action, preserving entries
for other names. Use callbacks for other actions or removal.

```ts
client
    .params(query => query.add('role', 'editor'))
    .headers(headers => headers.remove('Accept'));
```

See [Modification](#modification) for input values and action semantics.

### Query Parameters

Query names and values are case-sensitive.

Structured query input is always interpreted as plain text.
Query strings are serialized using `URLSearchParams`.

```ts
const users = eluent.to('https://example.com/users');

users
    .param('search', 'Ada Lovelace')
    .param('role', ['admin', 'editor']);

// https://example.com/users?search=Ada+Lovelace&role=admin&role=editor
```

Raw query strings can be supplied through `.to()` by selecting the
query component.

```ts
users.to('?search=Ada+Lovelace', ['query']);
```

Selecting the query component replaces the existing query.

An absent query and an empty query are distinct.

```ts
eluent.to('https://example.com');
eluent.to('https://example.com?');
```

Calling `param()` or `params()` establishes a query component even
when the resulting collection is empty.

Use a URL callback to remove the query component entirely.

```ts
users.to(url => url.without(['query']));
```

### Headers

Header names are case-insensitive and normalized to lowercase.
Leading and trailing HTTP whitespace is removed from values.

```ts
const client = eluent
    .header('Accept', 'application/json')
    .header('accept', 'text/plain');
```

The second value replaces the first. Use an array or a callback
with `add()` to retain multiple values.

Headers are converted to a native `Headers` instance when constructing
a request. Native header validation and combination rules apply at
that point.

## URL Instances (`EluentUrl`)

`EluentUrl` represents an immutable URL independently of a client.

```ts
import { EluentUrl } from 'eluent';

const url = EluentUrl.empty
    .with('https://example.com/api', true, 'encoded')
    .withPath(['users'], 'plain', 'add')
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

### Operations

| Method | Description |
| --- | --- |
| `.with(url, parts, input?)` | Replaces selected components |
| `.without(parts)` | Removes selected components |
| `.withRoot(url, input?)` | Replaces the root |
| `.withPath(value, input, action)` | Composes slash-delimited path components |
| `.withSegments(value, input, action)` | Composes individual path segments |
| `.withSlash(value)` | Controls the trailing slash |
| `.withQuery(value, action?)` / `.withQuery(string, input, action?)` | Composes query entries |

All URL operations leave the original instance unchanged.

```ts
const local = url.withRoot('http://localhost:3000', 'encoded');

const relative = url.without(['root']);

const unfiltered = url.without(['query']);
```

URL instances can represent absolute and relative addresses.
Whether a relative URL can be requested directly depends on the
configured fetcher and runtime.

### Path Composition

The `withPath()` and `withSegments()` methods accept arrays of
strings, native URLs, or `EluentUrl` instances.

Both require an action: `add` appends segments and `reset` replaces
the existing segments.

```ts
url.withPath(['123'], 'plain', 'add');
// https://example.com/api/users/123?page=1

url.withPath(['posts'], 'plain', 'reset');
// https://example.com/posts?page=1

url.withSegments(['a/b'], 'plain', 'reset');
// https://example.com/a%2Fb?page=1
```

String arrays require an explicit text type. When supplying a URL
instance, the action is supplied directly.

```ts
const target = new URL('https://other.org/posts');

url.withPath(target, 'reset');
// https://example.com/posts?page=1
```

Appending nonempty segments or replacing segments clears the trailing
slash. Use `with()` with the path component selected to replace the
complete path, including its trailing slash.

### Query Composition

The `withQuery()` method accepts structured input, query collections,
URLs, or raw query strings.

Query entries are appended by default. Passing `true` as the
action replaces the existing query collection.

```ts
url.withQuery({ limit: 10 }, 'add');
// https://example.com/api/users?page=1&limit=10

url.withQuery({ limit: 10 });
// https://example.com/api/users?limit=10
```

Raw query strings require an explicit text type.

```ts
url.withQuery('search=hello+world', 'encoded', 'reset');
// https://example.com/api/users?search=hello+world

url.withQuery('search=hello+world', 'plain', 'reset');
// https://example.com/api/users?search=hello%2Bworld
```

In encoded query strings, plus signs represent spaces and
percent-encoded sequences are decoded.

In plain query strings, plus signs and percent-encoded sequences
are interpreted literally.

An optional leading question mark is accepted.

Query strings are split into entries at ampersands and into names
and values at the first equals sign. Entries without an equals sign
have an empty value. Empty entries are omitted.

```ts
const url = EluentUrl.empty.withQuery('active&search=a=b', 'plain');

url.querystring; // active=&search=a%3Db
```

Composing query input establishes a query component even when the
supplied input contains no entries.

```ts
url.withQuery(EluentQuery.empty);
// https://example.com/api/users?

url.without(['query']);
// https://example.com/api/users
```

Replacing a query with an empty collection is distinct from removing
the query component.

## Collections (`EluentCollection`)

`EluentQuery` and `EluentHeaders` extend `EluentCollection`, an
immutable, ordered collection of name-value pairs.

Both can be constructed and composed independently of a client.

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

### Ranges

Collection operations can address individual occurrences or ranges
of occurrences of a particular name.

Skip values are zero-based and relative to entries matching the supplied
name, rather than their positions within the collection.

A limit specifies how many occurrences to inspect after skipping.
An omitted limit includes all remaining occurrences.

```ts
query.get('tag', 1);       // 'http'
query.getAll('tag', 0, 1); // ['typescript']
```

### Access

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

### Modification

Collections support four actions, each accepting a name and values,
an object, or an iterable of name-value pairs.

| Action | Description |
| --- | --- |
| `add` | Appends supplied entries |
| `set` | Modifies corresponding occurrences of supplied names |
| `replace` | Modifies corresponding occurrences and removes remaining occurrences of supplied names |
| `reset` | Rebuilds the entire collection from supplied entries |

```ts
const query = EluentQuery.empty.add({ tag: ['typescript', 'http'], page: 1 });

query.add('tag', 'fetch');
// tag=typescript&tag=http&page=1&tag=fetch

query.set('tag', 'fetch');
// tag=fetch&tag=http&page=1

query.replace('tag', 'fetch');
// tag=fetch&page=1

query.reset('tag', 'fetch');
// tag=fetch
```

All operations leave the original collection unchanged. The action
can also be supplied explicitly through `apply(input, action)` or
`apply(name, values, action)`.

#### Input Values

A scalar is equivalent to an array containing that scalar. Numbers
and booleans are converted to strings. An empty array supplies no
values for a name.

For `set` and `replace`, values are applied to corresponding
occurrences of each name in order.

| Value | Behavior |
| --- | --- |
| String, number, boolean | Replaces the corresponding occurrence |
| `undefined` | Preserves the corresponding occurrence |
| `null` | Removes the corresponding occurrence |

```ts
const query = EluentQuery.empty.add('sort', ['name', 'date', 'price', 'rating']);

query.set('sort', [undefined, null, 'title']);
// sort=name&sort=title&sort=rating

query.replace('sort', [undefined, null, 'title']);
// sort=name&sort=title

query.replace('sort', []);
// sort=name&sort=date&sort=price&sort=rating
```

Additional defined values are appended in input order. For `add`
and `reset`, null and undefined values are omitted. Reset starts
from an empty collection regardless of the supplied values.

#### Removal

Use `.remove()` to remove occurrences of a name.

```ts
const query = EluentQuery.empty.add('tag', [
    'typescript',
    'http',
    'typescript',
    'fetch'
]);

query.remove('tag');
// Empty query

query.remove('tag', 'typescript');
// tag=http&tag=fetch

query.remove('tag', undefined, 1, 2);
// tag=typescript&tag=fetch
```

When a value is supplied, only occurrences with that value within
the selected range are removed.

The range is determined independently of the value condition.

```ts
query.remove('tag', 'typescript', 1, 2);
// tag=typescript&tag=http&tag=fetch
```

### Queries (`EluentQuery`)

`EluentQuery` represents a collection of query parameters.

Raw query strings can be composed using `addQueryString()`,
`setQueryString()`, `replaceQueryString()`, and `resetQueryString()`.
Each accepts a query string and an explicit text type.
`applyQueryString(query, input, action)` accepts the action explicitly.

Use `.toQueryString()` or `.toString()` to obtain the serialized
query string without a leading question mark.

```ts
const query = EluentQuery.empty.add({
    search: 'hello world',
    page: 1
});

query.toQueryString(); // search=hello+world&page=1
query.toString();      // search=hello+world&page=1
```

Use `.toURLSearchParams()` to obtain an independent native
`URLSearchParams` instance.

```ts
const params = query.toURLSearchParams();

params.set('page', '2');

query.get('page'); // '1'
```

Query collections can be supplied directly to a client or used to
construct form-encoded request bodies.

```ts
const search = eluent
    .to('https://example.com/search')
    .params(query);

const form = EluentQuery.empty.add({
    name: 'Ada',
    active: true
});

await eluent
    .to('https://example.com/form')
    .post(form.toURLSearchParams());
```

### Headers (`EluentHeaders`)

`EluentHeaders` represents a collection of HTTP headers.

```ts
import { EluentHeaders } from 'eluent';

const headers = EluentHeaders.empty.add({
    Accept: 'application/json',
    'X-Feature': ['search', 'export']
});

headers.get('ACCEPT'); // 'application/json'
```

Use `.toHeaders()` to obtain an independent native `Headers` instance.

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
