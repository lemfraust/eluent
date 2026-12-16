export * from './EluentClient';

import { EluentClient } from './EluentClient';

export const eluent = (path: string) => new EluentClient(path);