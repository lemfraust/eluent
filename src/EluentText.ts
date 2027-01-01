export type EluentTextEncoding = 'plain' | 'encoded';

export const parseText = (text: string, encoding: EluentTextEncoding): string => {
    if (encoding === 'encoded')
        text = decodeURIComponent(text);

    if (!text.isWellFormed())
        throw new TypeError('Invalid Unicode');

    return text;
};