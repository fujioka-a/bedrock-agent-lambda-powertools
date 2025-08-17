import { Logger } from '@aws-lambda-powertools/logger';

const logger = new Logger({
  logLevel: 'debug',
  serviceName: 'book-search-agent',
});

export { logger };
