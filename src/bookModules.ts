import { logger } from './logger.js';
import type { Book } from './types.js';

import axios from 'axios';

// Google Books API base URL
const GOOGLE_BOOKS_API_URL = 'https://www.googleapis.com/books/v1/volumes';
const GOOGLE_BOOKS_API_KEY = process.env.GOOGLE_BOOKS_API_KEY || '';

/**
 * Search for books using Google Books API based on keywords
 */
export async function searchBooks(keywords: string, author = '', maxResults = 10): Promise<Book[]> {
  const startTime = Date.now();
  try {
    logger.debug({
      message: 'Searching books',
      keywords,
      author,
      maxResults,
    });

    // APIキーの確認
    if (!GOOGLE_BOOKS_API_KEY) {
      throw new Error('Google Books API key is not configured');
    }

    // クエリの構築（+区切りで結合）
    let query = keywords.replace(/,/g, '+');
    if (author) {
      query += `+inauthor:${author}`;
    }

    const params = {
      q: query,
      maxResults: Math.min(maxResults, 40), // Google Books APIの制限
      printType: 'books',
      langRestrict: 'ja',
      orderBy: 'relevance',
      key: GOOGLE_BOOKS_API_KEY,
    };

    logger.debug({
      message: 'Making API request to Google Books',
      url: GOOGLE_BOOKS_API_URL,
      query: query,
      params: { ...params, key: '[REDACTED]' },
    });

    const response = await axios.get(GOOGLE_BOOKS_API_URL, {
      params,
      timeout: 10000, // 10秒のタイムアウト
      headers: {
        'User-Agent': 'BookRecommendationApp/1.0',
      },
    });
    logger.debug({
      message: 'Received response from Google Books API',
      status: response.status,
      data: response.data,
    });

    const books: Book[] = [];

    if (response.data.items) {
      for (const item of response.data.items) {
        const volumeInfo = item.volumeInfo || {};

        // 基本的な検証
        if (!volumeInfo.title) {
          continue; // タイトルがない書籍はスキップ
        }

        const book: Book = {
          title: volumeInfo.title || 'Unknown Title',
          authors: volumeInfo.authors || ['Unknown Author'],
          description: volumeInfo.description || 'No description available.',
          publisher: volumeInfo.publisher,
          publishedDate: volumeInfo.publishedDate,
          pageCount: volumeInfo.pageCount,
          categories: volumeInfo.categories,
          infoLink: volumeInfo.infoLink,
          language: volumeInfo.language,
        };
        books.push(book);
      }
    }

    logger.info({
      message: 'Books search completed',
      books,
      Items: books.length,
    });

    return books;
  } catch (error) {
    const duration = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    // Axiosエラーの詳細ログ
    if (axios.isAxiosError(error)) {
      const statusCode = error.response?.status;
      const responseData = error.response?.data;

      logger.error({
        message: 'Failed to search books',
        keywords,
        error: errorMessage,
        statusCode,
        responseData,
        durationMs: duration,
        ...(process.env.NODE_ENV !== 'production' && error.stack ? { stack: error.stack } : {}),
      });

      // 特定のエラーに対する対処
      if (statusCode === 400) {
        logger.warn({
          message: 'Bad request to Google Books API - possibly invalid query or API key',
          keywords,
          statusCode,
          responseData,
        });
      } else if (statusCode === 403) {
        logger.error({
          message: 'Google Books API access forbidden - check API key and quotas',
          statusCode,
          responseData,
        });
      } else if (statusCode === 429) {
        logger.warn({
          message: 'Google Books API rate limit exceeded',
          statusCode,
          responseData,
        });
      }
    } else {
      logger.error({
        message: 'Failed to search books',
        keywords,
        error: errorMessage,
        durationMs: duration,
        ...(process.env.NODE_ENV !== 'production' && error instanceof Error && error.stack
          ? { stack: error.stack }
          : {}),
      });
    }

    return [];
  }
}

/**
 * Get detailed information about a specific book
 */
export async function getBookDetails(bookId: string): Promise<Book | null> {
  const startTime = Date.now();
  try {
    logger.debug({
      message: 'Getting book details',
      bookId,
    });

    const params = {
      key: GOOGLE_BOOKS_API_KEY,
    };

    const response = await axios.get(`${GOOGLE_BOOKS_API_URL}/${bookId}`, {
      params,
    });
    const data = response.data;
    const volumeInfo = data.volumeInfo || {};

    const bookDetails: Book = {
      title: volumeInfo.title || 'Unknown Title',
      authors: volumeInfo.authors || ['Unknown Author'],
      description: volumeInfo.description || 'No description available.',
      publisher: volumeInfo.publisher,
      publishedDate: volumeInfo.publishedDate,
      pageCount: volumeInfo.pageCount,
      categories: volumeInfo.categories,
      infoLink: volumeInfo.infoLink,
      language: volumeInfo.language,
    };

    const duration = Date.now() - startTime;
    logger.info({
      message: 'Book details retrieved',
      bookId,
      title: bookDetails.title,
      durationMs: duration,
    });

    return bookDetails;
  } catch (error) {
    const duration = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    // 404エラーはWARNレベルでログ記録（エラーではなく、単に見つからなかっただけ）
    if (axios.isAxiosError(error) && error.response && error.response.status === 404) {
      logger.warn({
        message: 'Book not found',
        bookId,
        statusCode: 404,
        durationMs: duration,
      });

      // 404エラーの場合は例外を再スローして上位で処理
      throw error;
    }
    logger.error({
      message: 'Failed to get book details',
      bookId,
      error: errorMessage,
      statusCode: axios.isAxiosError(error) && error.response ? error.response.status : 'unknown',
      durationMs: duration,
      ...(process.env.NODE_ENV !== 'production' && error instanceof Error ? { stack: error.stack } : {}),
    });

    return null;
  }
}
