export type EluentTextType = 'encoded' | 'plain';

export const parseText = (text: string, input: EluentTextType): string => {
    if (input === 'encoded')
        text = decodeURIComponent(text);

    if (!text.isWellFormed())
        throw new TypeError('Invalid Unicode');

    return text;
};