import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateArticleReadMinutes,
  getArticleWordCount,
  getSectionPreview,
  normalizeArchiveArticles,
} from '../src/app/lib/archive-content.js';

test('normalizeArchiveArticles drops invalid entries and normalizes ids', () => {
  const input = [
    null,
    {
      id: 'Hello World',
      image: 'https://example.com/image.jpg',
      title: 'Title',
      summary: 'Summary text',
      category: 'Control',
      sourceTitle: 'Source',
      sourcePublisher: 'Publisher',
      sourceUrl: 'https://example.com/source',
      sections: [{ heading: 'One', body: ['Alpha beta'] }],
    },
    {
      id: 'hello-world',
      image: 'https://example.com/image-2.jpg',
      title: 'Title 2',
      summary: 'Summary 2',
      category: 'InvalidCategory',
      sourceTitle: 'Source 2',
      sourcePublisher: 'Publisher 2',
      sourceUrl: 'javascript:alert(1)',
      sections: [{ heading: 'Two', body: ['Gamma delta'] }],
    },
  ];

  const normalized = normalizeArchiveArticles(input);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].id, 'hello-world');
  assert.equal(normalized[1].id, 'hello-world-2');
  assert.equal(normalized[1].category, 'Control');
  assert.equal(normalized[1].sourceUrl, undefined);
});

test('estimateArticleReadMinutes computes from words when readMinutes absent', () => {
  const article = {
    title: 'A B C',
    summary: 'D E F',
    sections: [
      { heading: 'G H', body: ['I J K L M', 'N O P Q'] },
    ],
  };

  const words = getArticleWordCount(article);
  assert.equal(words, 17);
  assert.equal(estimateArticleReadMinutes(article, 200), 1);
});

test('getSectionPreview extracts first sentence safely', () => {
  const preview = getSectionPreview({ body: ['First sentence. Second sentence with details.'] });
  assert.equal(preview, 'First sentence.');
  assert.equal(getSectionPreview({ body: [] }), '');
});

test('normalizeArchiveArticles uses heroImage fallback and drops items without image', () => {
  const input = [
    {
      id: 'hero-backed',
      heroImage: 'https://example.com/hero.jpg',
      title: 'Has hero image',
      summary: 'Summary',
      category: 'Spontaneity',
      sourceTitle: 'Source',
      sourcePublisher: 'Publisher',
      sections: [{ heading: 'One', body: ['Paragraph one.'] }],
    },
    {
      id: 'no-media',
      title: 'No media',
      summary: 'Summary',
      category: 'Control',
      sourceTitle: 'Source',
      sourcePublisher: 'Publisher',
      sections: [{ heading: 'One', body: ['Paragraph one.'] }],
    },
  ];

  const normalized = normalizeArchiveArticles(input);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].id, 'hero-backed');
  assert.equal(normalized[0].image, 'https://example.com/hero.jpg');
  assert.equal(normalized[0].category, 'Spontaneity');
});

test('estimateArticleReadMinutes enforces minimum wordsPerMinute floor', () => {
  const article = {
    title: 'One two',
    summary: 'three four',
    sections: [{ heading: 'five six', body: ['seven eight nine ten eleven twelve'] }],
  };

  const fastRead = estimateArticleReadMinutes(article, 400);
  const clampedRead = estimateArticleReadMinutes(article, 60);
  assert.equal(fastRead, clampedRead);
});
