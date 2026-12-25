export type EluentHeaderMap = Record<string, string>;

export type EluentHeaderIterable = Iterable<readonly [key: string, value: string]>;

export type EluentHeaders = EluentHeaderMap | EluentHeaderIterable;
