import { describe, expect, test } from 'vitest';
import { EluentUrl } from '../src/EluentUrl';

describe('EluentUrl', () => {
    describe('construction', () => {
        test('constructs an empty URL', () => {
            const url = new EluentUrl();

            expect(url.kind).toBe('');
            expect(url.host).toBe('');
            expect(url.port).toBeUndefined();
            expect(url.absolute).toBe(false);
            expect(url.root).toBe('');
            expect(url.segments).toEqual([]);
            expect(url.slash).toBe(false);
            expect(url.path).toBe('');
            expect(url.params).toBeUndefined();
            expect(url.query).toBeUndefined();
            expect(url.address).toBe('');
            expect(url.href).toBe('');
            expect(url.toString()).toBe('');
        });

        test('exposes a stable empty singleton', () => {
            expect(EluentUrl.empty).toBe(EluentUrl.empty);
        });

        test('constructs independent instances', () => {
            expect(new EluentUrl()).not.toBe(new EluentUrl());
            expect(new EluentUrl()).not.toBe(EluentUrl.empty);
        });

        test('exposes equivalent empty states', () => {
            expect(new EluentUrl().href).toBe(EluentUrl.empty.href);
        });

        test('preserves the empty singleton after modification', () => {
            const url = EluentUrl.empty.withSlash(true);

            expect(url).not.toBe(EluentUrl.empty);
            expect(url.href).toBe('/');
            expect(EluentUrl.empty.href).toBe('');
            expect(EluentUrl.empty.slash).toBe(false);
        });
    });

    describe('root', () => {
        test.each([
            ['', '', '', undefined, false, ''],
            ['.', '.', '', undefined, false, '.'],
            ['http://example.com', 'http', 'example.com', undefined, true, 'http://example.com'],
            ['https://example.com', 'https', 'example.com', undefined, true, 'https://example.com'],
            ['https://example.com:8080', 'https', 'example.com', 8080, true, 'https://example.com:8080'],
            ['HTTP://EXAMPLE.COM', 'http', 'example.com', undefined, true, 'http://example.com'],
            ['http://example.com:80', 'http', 'example.com', undefined, true, 'http://example.com'],
            ['https://example.com:443', 'https', 'example.com', undefined, true, 'https://example.com'],
            ['http://example.com:0', 'http', 'example.com', 0, true, 'http://example.com:0'],
            ['http://example.com:65535', 'http', 'example.com', 65535, true, 'http://example.com:65535'],
            ['https://[::1]:8080', 'https', '[::1]', 8080, true, 'https://[::1]:8080'],
            ['https://bücher.example', 'https', 'xn--bcher-kva.example', undefined, true, 'https://xn--bcher-kva.example'],
        ] as const)(
            'parses root from "%s"',
            (source, kind, host, port, absolute, root) => {
                const url = EluentUrl.empty.withRoot(source, 'text');

                expect(url.kind).toBe(kind);
                expect(url.host).toBe(host);
                expect(url.port).toBe(port);
                expect(url.absolute).toBe(absolute);
                expect(url.root).toBe(root);
                expect(url.href).toBe(root);
            }
        );

        test.each([
            'ftp://example.com',
            'ws://example.com',
            '//example.com',
            'https://',
            'https://example.com:65536',
            'https://example.com:-1',
            'https://example.com:abc',
            'https://user:password@example.com',
            'https://example.com#fragment',
            'https://example.com#',
        ])('rejects invalid or unsupported URL "%s"', source => {
            expect(() => EluentUrl.empty.withRoot(source, 'text')).toThrow(TypeError);
        });

        test('imports root from a native URL', () => {
            const source = new URL('https://example.com:8080/path?a=1');
            const url = EluentUrl.empty.withRoot(source);

            expect(url.root).toBe('https://example.com:8080');
            expect(url.path).toBe('');
            expect(url.query).toBeUndefined();
        });

        test('imports root from another EluentUrl', () => {
            const source = EluentUrl.empty.with(
                'https://example.com:8080/path?a=1', true, 'text'
            );

            const url = EluentUrl.empty.withRoot(source);

            expect(url.root).toBe('https://example.com:8080');
            expect(url.path).toBe('');
            expect(url.query).toBeUndefined();
        });

        test('replaces root without modifying path or query', () => {
            const source = EluentUrl.empty.with(
                'https://example.com:8080/path?a=1', true, 'text'
            );

            const url = source.withRoot('http://localhost', 'text');

            expect(url.href).toBe('http://localhost/path?a=1');
            expect(url.port).toBeUndefined();
            expect(source.href).toBe('https://example.com:8080/path?a=1');
        });

        test('replaces absolute root with relative root', () => {
            const source = EluentUrl.empty.with(
                'https://example.com:8080/path?a=1', true, 'text'
            );

            const url = source.withRoot('.', 'text');

            expect(url.kind).toBe('.');
            expect(url.host).toBe('');
            expect(url.port).toBeUndefined();
            expect(url.absolute).toBe(false);
            expect(url.href).toBe('./path?a=1');
        });

        test('removes root without modifying path or query', () => {
            const source = EluentUrl.empty.with(
                'https://example.com:8080/path?a=1', true, 'text'
            );

            const url = source.without(['root']);

            expect(url.root).toBe('');
            expect(url.host).toBe('');
            expect(url.port).toBeUndefined();
            expect(url.absolute).toBe(false);
            expect(url.href).toBe('/path?a=1');
        });
    });
});