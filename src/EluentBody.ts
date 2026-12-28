export type EluentSerializable =
    | null
    | boolean
    | number
    | string
    | readonly EluentSerializable[]
    | { readonly [key: string]: EluentSerializable; };

export type EluentRequestBody = BodyInit | EluentSerializable;

export type EluentResponseBody = Body;