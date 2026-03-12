export type ArchiveCategory = 'Control' | 'Spontaneity' | 'Symbiosis';

export type ArchiveSection = {
  id: string;
  heading: string;
  body: string[];
  image?: string;
  imageCaption?: string;
};

export type ArchiveArticle = {
  id: string;
  image: string;
  heroImage?: string;
  heroImageCaption?: string;
  summary: string;
  title: string;
  category: ArchiveCategory;
  delay: number;
  cardHeight: number;
  period: string;
  lens: string;
  themes: string[];
  sourceTitle: string;
  sourcePublisher: string;
  sourceUrl?: string;
  sections: ArchiveSection[];
  readMinutes: number;
};

export declare function getArticleWordCount(article: Partial<ArchiveArticle> | null | undefined): number;
export declare function estimateArticleReadMinutes(article: Partial<ArchiveArticle> | null | undefined, wordsPerMinute?: number): number;
export declare function normalizeArchiveArticles(rawArticles: unknown): ArchiveArticle[];
export declare function getSectionPreview(section: Partial<ArchiveSection> | null | undefined): string;
