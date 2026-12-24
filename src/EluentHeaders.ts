export type EluentHeaderMap = Record<string, string>;

export type EluentHeaderList = [key: string, value: string][];

export type EluentHeaders = EluentHeaderMap | EluentHeaderList;
