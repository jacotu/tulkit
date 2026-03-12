const ARTICLE_CATEGORIES = new Set(['Control', 'Spontaneity', 'Symbiosis']);

const isHttpUrl = (value) => {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const normalizeText = (value, fallback = '') => {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : fallback;
};

const normalizeSection = (section, index) => {
  if (!section || typeof section !== 'object') return null;

  const heading = normalizeText(section.heading, `Section ${index + 1}`);
  const paragraphs = Array.isArray(section.body)
    ? section.body.map((paragraph) => normalizeText(paragraph)).filter(Boolean)
    : [];

  if (paragraphs.length === 0) return null;

  const idBase = normalizeText(section.id, `section-${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/(^-|-$)/g, '') || `section-${index + 1}`;

  return {
    id: idBase,
    heading,
    body: paragraphs,
    image: isHttpUrl(section.image) ? section.image : undefined,
    imageCaption: normalizeText(section.imageCaption),
  };
};

const countWords = (value) => {
  if (typeof value !== 'string') return 0;
  return value.trim().split(/\s+/).filter(Boolean).length;
};

export function getArticleWordCount(article) {
  if (!article || typeof article !== 'object') return 0;

  let words = 0;
  words += countWords(article.title);
  words += countWords(article.summary);

  if (Array.isArray(article.sections)) {
    for (const section of article.sections) {
      words += countWords(section.heading);
      if (Array.isArray(section.body)) {
        for (const paragraph of section.body) {
          words += countWords(paragraph);
        }
      }
    }
  }

  return words;
}

export function estimateArticleReadMinutes(article, wordsPerMinute = 200) {
  const words = getArticleWordCount(article);
  if (words === 0) return 1;
  return Math.max(1, Math.ceil(words / Math.max(120, wordsPerMinute)));
}

export function normalizeArchiveArticles(rawArticles) {
  if (!Array.isArray(rawArticles)) return [];

  const usedIds = new Set();
  const normalizedArticles = [];

  rawArticles.forEach((rawArticle, index) => {
    if (!rawArticle || typeof rawArticle !== 'object') return;

    const fallbackId = `article-${index + 1}`;
    const proposedId = normalizeText(rawArticle.id, fallbackId)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/(^-|-$)/g, '') || fallbackId;

    let id = proposedId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${proposedId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    const sections = Array.isArray(rawArticle.sections)
      ? rawArticle.sections.map((section, sectionIndex) => normalizeSection(section, sectionIndex)).filter(Boolean)
      : [];

    const fallbackImage = normalizeText(rawArticle.image);
    const sourceUrl = isHttpUrl(rawArticle.sourceUrl) ? rawArticle.sourceUrl : undefined;

    const article = {
      id,
      image: fallbackImage,
      heroImage: isHttpUrl(rawArticle.heroImage) ? rawArticle.heroImage : undefined,
      heroImageCaption: normalizeText(rawArticle.heroImageCaption),
      summary: normalizeText(rawArticle.summary, 'Editorial summary coming soon.'),
      title: normalizeText(rawArticle.title, 'Untitled article'),
      category: ARTICLE_CATEGORIES.has(rawArticle.category) ? rawArticle.category : 'Control',
      delay: typeof rawArticle.delay === 'number' ? rawArticle.delay : 0,
      cardHeight: typeof rawArticle.cardHeight === 'number' ? rawArticle.cardHeight : 380,
      period: normalizeText(rawArticle.period),
      lens: normalizeText(rawArticle.lens),
      themes: Array.isArray(rawArticle.themes)
        ? rawArticle.themes.map((theme) => normalizeText(theme)).filter(Boolean).slice(0, 6)
        : [],
      sourceTitle: normalizeText(rawArticle.sourceTitle, 'Source'),
      sourcePublisher: normalizeText(rawArticle.sourcePublisher, 'Reference'),
      sourceUrl,
      sections,
    };

    const explicitMinutes = Number(rawArticle.readMinutes);
    article.readMinutes = Number.isFinite(explicitMinutes) && explicitMinutes > 0
      ? explicitMinutes
      : estimateArticleReadMinutes(article);

    if (!article.image && article.heroImage) {
      article.image = article.heroImage;
    }

    if (!article.image) return;

    normalizedArticles.push(article);
  });

  return normalizedArticles;
}

export function getSectionPreview(section) {
  if (!section || !Array.isArray(section.body) || section.body.length === 0) return '';
  const firstParagraph = normalizeText(section.body[0]);
  if (!firstParagraph) return '';
  const sentence = firstParagraph.split(/(?<=[.!?])\s+/)[0] || firstParagraph;
  return sentence.slice(0, 110);
}
