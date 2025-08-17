import type { Context } from 'aws-lambda';
import {
  BedrockAgentFunctionResolver,
  BedrockFunctionResponse,
} from '@aws-lambda-powertools/event-handler/bedrock-agent';
import type { BedrockAgentFunctionEvent } from '@aws-lambda-powertools/event-handler/types';
import { Metrics, MetricUnit } from '@aws-lambda-powertools/metrics';
import { Tracer } from '@aws-lambda-powertools/tracer';

import { searchBooks } from './bookModules.js';
import { logger } from './logger.js';

// appを作成（Agentからのエントリポイントとして機能）
const app = new BedrockAgentFunctionResolver({ logger });

const tracer = new Tracer({
  serviceName: 'searchBooksAgent',
});
const metrics = new Metrics({
  namespace: 'searchBooks',
  serviceName: 'searchBooksAgent',
});

// Toolの定義（searchBooks）
app.tool<{ keywords: string; author: string }>(
  async ({ keywords, author }, { event }) => {
    // 以降の全ロギングに対して、以下パラメータを表示
    logger.appendKeys({ keywords, author, tool: 'searchBooks' });

    logger.info('searchBooks called');

    try {
      // Tool logic
      const books = await searchBooks(keywords, author, 10);
      metrics.addMetric('searchBooksSucceeded', MetricUnit.Count, 1);
      return books.map((book) => ({ ...book }));
    } catch (error) {
      logger.error('error retrieving books', { error });
      metrics.addMetric('searchBooksFailed', MetricUnit.Count, 1);

      const { sessionAttributes, promptSessionAttributes, knowledgeBasesConfiguration } = event;
      return new BedrockFunctionResponse({
        responseState: 'FAILURE',
        body: 'Error retrieving books',
        sessionAttributes,
        promptSessionAttributes,
        knowledgeBasesConfiguration,
      });
    } finally {
      logger.removeKeys(['keywords', 'author', 'tool']);
      // addMetricした結果を反映
      try {
        metrics.publishStoredMetrics();
      } catch (metricsError) {
        logger.error({
          message: 'Failed to publish metrics',
          error: metricsError instanceof Error ? metricsError.message : 'Unknown error',
        });
      }
    }
  },
  {
    // BedrockAgentFunctionResolverが、Tool useとして識別するメタデータ
    name: 'searchBooks',
    description: 'Search for books by author or keywords',
  },
);

export const handler = async (event: unknown, context: Context) => {
  logger.logEventIfEnabled(event);
  logger.setCorrelationId((event as BedrockAgentFunctionEvent).sessionId);
  logger.appendKeys({ requestId: context.awsRequestId });
  return app.resolve(event as BedrockAgentFunctionEvent, context);
};
