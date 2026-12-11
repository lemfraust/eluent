export * from './Eluent';

import { Eluent } from './Eluent';

export const eluent = (path: string) => new Eluent(path);