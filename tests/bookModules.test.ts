import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import axios from 'axios';

// axiosをモック化
vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    isAxiosError: vi.fn(),
  },
}));

// loggerをモック化
vi.mock('../src/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const mockedAxios = axios as any;

describe('bookModules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('searchBooks', () => {
    it('should return empty array when API call fails', async () => {
      // 動的インポートを使用してテスト時に環境変数を設定
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { searchBooks } = await import('../src/bookModules.js');
      
      mockedAxios.get.mockRejectedValueOnce(new Error('API Error'));

      const result = await searchBooks('test');

      expect(result).toEqual([]);
    });

    it('should return empty array when no items in response', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { searchBooks } = await import('../src/bookModules.js');
      
      const mockResponse = {
        status: 200,
        data: {
          items: null,
        },
      };

      mockedAxios.get.mockResolvedValueOnce(mockResponse);

      const result = await searchBooks('nonexistent');

      expect(result).toEqual([]);
    });

    it('should process books correctly when API returns valid data', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { searchBooks } = await import('../src/bookModules.js');
      
      const mockResponse = {
        status: 200,
        data: {
          items: [
            {
              volumeInfo: {
                title: 'Test Book',
                authors: ['Test Author'],
                description: 'Test description',
              },
            },
          ],
        },
      };

      mockedAxios.get.mockResolvedValueOnce(mockResponse);

      const result = await searchBooks('test');

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Test Book');
      expect(result[0].authors).toEqual(['Test Author']);
      expect(result[0].description).toBe('Test description');
    });

    it('should skip books without title', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { searchBooks } = await import('../src/bookModules.js');
      
      const mockResponse = {
        status: 200,
        data: {
          items: [
            {
              volumeInfo: {
                // titleがない
                authors: ['Test Author'],
              },
            },
            {
              volumeInfo: {
                title: 'Valid Book',
                authors: ['Valid Author'],
              },
            },
          ],
        },
      };

      mockedAxios.get.mockResolvedValueOnce(mockResponse);

      const result = await searchBooks('test');

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Valid Book');
    });

    it('should handle missing authors and description', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { searchBooks } = await import('../src/bookModules.js');
      
      const mockResponse = {
        status: 200,
        data: {
          items: [
            {
              volumeInfo: {
                title: 'Minimal Book',
                // authors と description が省略
              },
            },
          ],
        },
      };

      mockedAxios.get.mockResolvedValueOnce(mockResponse);

      const result = await searchBooks('test');

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Minimal Book');
      expect(result[0].authors).toEqual(['Unknown Author']);
      expect(result[0].description).toBe('No description available.');
    });

    it('should return empty array when API key is not configured', async () => {
      delete process.env.GOOGLE_BOOKS_API_KEY;
      // モジュールキャッシュをクリア
      vi.resetModules();
      const { searchBooks } = await import('../src/bookModules.js');

      const result = await searchBooks('test');

      expect(result).toEqual([]);
    });
  });

  describe('getBookDetails', () => {
    it('should return null when API call fails with non-404 error', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { getBookDetails } = await import('../src/bookModules.js');
      
      const error = new Error('Server Error');
      (error as any).response = { status: 500 };
      mockedAxios.isAxiosError.mockReturnValue(true);
      mockedAxios.get.mockRejectedValueOnce(error);

      const result = await getBookDetails('error-book-id');

      expect(result).toBeNull();
    });

    it('should throw error when book is not found (404)', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { getBookDetails } = await import('../src/bookModules.js');
      
      const error = new Error('Not Found');
      (error as any).response = { status: 404 };
      mockedAxios.isAxiosError.mockReturnValue(true);
      mockedAxios.get.mockRejectedValueOnce(error);

      await expect(getBookDetails('nonexistent-book-id')).rejects.toThrow('Not Found');
    });

    it('should return book details when API call is successful', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { getBookDetails } = await import('../src/bookModules.js');
      
      const mockResponse = {
        status: 200,
        data: {
          volumeInfo: {
            title: 'Detailed Book',
            authors: ['Detail Author'],
            description: 'Detailed description',
          },
        },
      };

      mockedAxios.get.mockResolvedValueOnce(mockResponse);

      const result = await getBookDetails('test-book-id');

      expect(result).not.toBeNull();
      expect(result?.title).toBe('Detailed Book');
      expect(result?.authors).toEqual(['Detail Author']);
      expect(result?.description).toBe('Detailed description');
    });

    it('should handle missing volumeInfo fields', async () => {
      process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
      const { getBookDetails } = await import('../src/bookModules.js');
      
      const mockResponse = {
        status: 200,
        data: {
          volumeInfo: {
            title: 'Minimal Book',
            // 他のフィールドは省略
          },
        },
      };

      mockedAxios.get.mockResolvedValueOnce(mockResponse);

      const result = await getBookDetails('minimal-book-id');

      expect(result).not.toBeNull();
      expect(result?.title).toBe('Minimal Book');
      expect(result?.authors).toEqual(['Unknown Author']);
      expect(result?.description).toBe('No description available.');
    });
  });
});
