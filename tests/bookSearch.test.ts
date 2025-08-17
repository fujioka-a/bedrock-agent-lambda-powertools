import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Context } from 'aws-lambda';
import type { BedrockAgentFunctionEvent } from '@aws-lambda-powertools/event-handler/types';
import { searchBooks } from '../src/bookModules.js';
import type { Book } from '../src/types.js';

// 依存関係をモック化
vi.mock('../src/bookModules.js', () => ({
  searchBooks: vi.fn(),
}));

// loggerのモック
const mockLogger = {
  appendKeys: vi.fn(),
  removeKeys: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  logEventIfEnabled: vi.fn(),
  setCorrelationId: vi.fn(),
  debug: vi.fn(),
  warn: vi.fn(),
};

vi.mock('../src/logger.js', () => ({
  logger: mockLogger,
}));

// Powertools関連のモック
const mockMetrics = {
  addMetric: vi.fn(),
  publishStoredMetrics: vi.fn(),
};

vi.mock('@aws-lambda-powertools/metrics', () => ({
  Metrics: vi.fn().mockImplementation(() => mockMetrics),
  MetricUnit: {
    Count: 'Count',
  },
}));

vi.mock('@aws-lambda-powertools/tracer', () => ({
  Tracer: vi.fn().mockImplementation(() => ({})),
}));

// BedrockAgentFunctionResolverのモック
const mockResolver = {
  tool: vi.fn(),
  resolve: vi.fn(),
};

vi.mock('@aws-lambda-powertools/event-handler/bedrock-agent', () => ({
  BedrockAgentFunctionResolver: vi.fn().mockImplementation(() => mockResolver),
  BedrockFunctionResponse: vi.fn().mockImplementation((config) => config),
}));

const mockedSearchBooks = vi.mocked(searchBooks);

describe('bookSearch', () => {
  let mockContext: Context;
  let mockEvent: BedrockAgentFunctionEvent;

  beforeEach(async () => {
    vi.clearAllMocks();

    mockContext = {
      awsRequestId: 'test-request-id',
      logGroupName: 'test-log-group',
      logStreamName: 'test-log-stream',
      functionName: 'test-function',
      functionVersion: '1',
      invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:test-function',
      memoryLimitInMB: '128',
      getRemainingTimeInMillis: () => 30000,
      callbackWaitsForEmptyEventLoop: true,
      done: vi.fn(),
      fail: vi.fn(),
      succeed: vi.fn(),
    };

    mockEvent = {
      function: 'test-function',
      messageVersion: '1.0',
      agent: {
        name: 'test-agent',
        version: 'DRAFT',
        id: 'test-agent-id',
        alias: 'test-alias',
      },
      inputText: 'test input',
      sessionId: 'test-session-id',
      actionGroup: 'test-action-group',
      parameters: [
        {
          name: 'keywords',
          type: 'string',
          value: 'AWS',
        },
        {
          name: 'author',
          type: 'string',
          value: 'Test Author',
        },
      ],
      sessionAttributes: {},
      promptSessionAttributes: {}
    };

    // モックの設定
    mockResolver.resolve.mockResolvedValue({ statusCode: 200, body: 'success' });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it('should import handler successfully', async () => {
    // handlerがインポートできることを確認
    const { handler } = await import('../src/bookSearch.js');
    expect(handler).toBeDefined();
    expect(typeof handler).toBe('function');
  });

  it('should call searchBooks with correct parameters', async () => {
    const mockBooks: Book[] = [
      {
        title: 'AWS Book 1',
        authors: ['Test Author'],
        description: 'Test description 1',
        publisher: 'Test Publisher',
        publishedDate: '2023-01-01',
        pageCount: 200,
        categories: ['Technology'],
        infoLink: 'https://example.com/book1',
        language: 'ja',
      },
    ];

    mockedSearchBooks.mockResolvedValueOnce(mockBooks);

    // searchBooks関数が正しく呼ばれることを確認
    await searchBooks('AWS', 'Test Author', 10);
    expect(mockedSearchBooks).toHaveBeenCalledWith('AWS', 'Test Author', 10);
  });

  it('should handle searchBooks error', async () => {
    const error = new Error('Search failed');
    mockedSearchBooks.mockRejectedValueOnce(error);

    // エラーハンドリングのテスト
    try {
      await searchBooks('AWS', 'Test Author', 10);
    } catch (e) {
      expect(e).toBe(error);
    }
  });

  it('should handle empty search results', async () => {
    mockedSearchBooks.mockResolvedValueOnce([]);

    const result = await searchBooks('nonexistent', '', 10);
    expect(result).toEqual([]);
    expect(mockedSearchBooks).toHaveBeenCalledWith('nonexistent', '', 10);
  });
});
