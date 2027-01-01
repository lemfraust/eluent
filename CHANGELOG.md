## v0.1.0 - Initial Release

- Introduced Eluent, an immutable, fluent, and type-safe HTTP client built on the Fetch API.
- Added the `eluent()` factory function for convenient client initialization.
- Implemented composable URL paths, query parameters, headers, and request configuration.
- Added automatic request body serialization and JSON response decoding.
- Introduced declarative response handling through `on()`, `else()`, and `catch()`.
- Supported exact, wildcard, and multiple HTTP status matching.
- Implemented inferred discriminated result unions based on registered handlers.
- Added support for synchronous and asynchronous response parsers.
- Provided convenience methods for GET, HEAD, POST, PUT, PATCH, and DELETE requests.

---

## v0.2.0 - Composable URLs and Collections

- Replaced the `eluent()` factory function with an immutable `eluent` instance.
- Introduced `EluentUrl` for explicit and predictable URL composition.
- Added selective replacement of URL root, path, and query components.
- Distinguished slash-delimited paths from individual path segments.
- Added explicit trailing slash control and encoded and plain text input.
- Introduced `EluentCollection`, `EluentQuery`, and `EluentHeaders` as immutable, ordered collections.
- Added support for multiple values, duplicate entries, and iterable collection input.
- Introduced throwing response handlers through `throw()`.
- Replaced response parsers with resolvers that receive response context and support native body consumption.
- Added support for independently defined handler objects.
- Fixed request body support to include native `BodyInit` values.

---

## v0.3.0 - Unified Collection Composition and Refinements

- Added `EluentClient` operations through `.method()` and `.execute()` for reusable HTTP operations, with consistent HTTP method support across execution and configuration.
- Expanded `EluentQuery` and `EluentHeaders` operations through shared `EluentCollection` methods: `add()`, `set()`, `replace()`, `reset()`, and `apply()`, with consistent handling of individual values and arrays.
- Changed `EluentClient` query and header configuration to replace existing values for supplied names.
- Changed `EluentClient` query and header callbacks to replace their respective collections.
- Updated `EluentClient` query callbacks to always receive an `EluentQuery` instance.
- Extended `EluentUrl` path and segment composition with explicit control over appending and resetting.
- Extended `EluentUrl` query composition to support all four collection actions.
- Reorganized the README with progressive usage examples, improved navigation, and updated API documentation.

---

## v0.4.0 - URL Composition Refinements

- Renamed `EluentTextType` to `EluentTextEncoding`.
- Consolidated `EluentUrl.withPath()` from `withSegments()` and `withPath()`, introducing `EluentPathFormat` to distinguish path strings from individual segments.
- Extended `EluentUrl` and `EluentClient` to preserve empty segments when composing from existing URLs or individual segments.

---

## v0.5.0 — Error Origins

- Added validation of header names and values during composition.
- Introduced `EluentErrorOrigin` to identify the operation from which an exception originated.
- Extended `EluentExceptionContext` with the `origin` property.