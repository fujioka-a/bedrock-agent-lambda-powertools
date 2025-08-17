export interface Book {
  title: string;
  authors: string[];
  description: string;
  publisher?: string;
  publishedDate?: string;
  pageCount?: number;
  categories?: string[];
  infoLink?: string;
  language?: string;
}
