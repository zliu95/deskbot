const { Tool } = require('./base');
const { JSDOM } = require('jsdom');
const { Readability } = require('@mozilla/readability');

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_2) AppleWebKit/537.36';

function stripTags(text) {
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function normalize(text) {
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

class WebSearchTool extends Tool {
  constructor({ apiKey = '', maxResults = 5 } = {}) {
    super();
    this.apiKey = apiKey || process.env.BRAVE_API_KEY || '';
    this.maxResults = maxResults;
  }

  get name() {
    return 'web_search';
  }

  get description() {
    return 'Search the web. Returns titles, URLs, and snippets.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
        count: { type: 'integer', description: 'Results (1-10)', minimum: 1, maximum: 10 }
      },
      required: ['query']
    };
  }

  async execute({ query, count }) {
    if (!this.apiKey) return 'Error: BRAVE_API_KEY not configured';
    const n = Math.min(Math.max(count || this.maxResults, 1), 10);

    try {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', String(n));

      const response = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': this.apiKey
        }
      });

      if (!response.ok) {
        return `Error: ${response.status} ${response.statusText}`;
      }

      const data = await response.json();
      const results = data?.web?.results || [];
      if (!results.length) return `No results for: ${query}`;

      const lines = [`Results for: ${query}\n`];
      results.slice(0, n).forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.title || ''}\n   ${item.url || ''}`);
        if (item.description) {
          lines.push(`   ${item.description}`);
        }
      });

      return lines.join('\n');
    } catch (error) {
      return `Error: ${error}`;
    }
  }
}

class WebFetchTool extends Tool {
  constructor({ maxChars = 50000 } = {}) {
    super();
    this.maxChars = maxChars;
  }

  get name() {
    return 'web_fetch';
  }

  get description() {
    return 'Fetch URL and extract readable content (HTML → markdown/text).';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to fetch' },
        extractMode: { type: 'string', enum: ['markdown', 'text'], default: 'markdown' },
        maxChars: { type: 'integer', minimum: 100 }
      },
      required: ['url']
    };
  }

  async execute({ url, extractMode = 'markdown', maxChars }) {
    const limit = maxChars || this.maxChars;
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT }
      });

      const contentType = response.headers.get('content-type') || '';
      const rawText = await response.text();

      let text = rawText;
      let extractor = 'raw';

      if (contentType.includes('application/json')) {
        text = JSON.stringify(JSON.parse(rawText), null, 2);
        extractor = 'json';
      } else if (contentType.includes('text/html') || rawText.trim().toLowerCase().startsWith('<!doctype')) {
        const dom = new JSDOM(rawText, { url });
        const reader = new Readability(dom.window.document);
        const article = reader.parse();
        const content = article?.content || rawText;
        const title = article?.title || '';
        if (extractMode === 'markdown') {
          text = this.toMarkdown(content);
          if (title) text = `# ${title}\n\n${text}`;
        } else {
          text = normalize(stripTags(content));
        }
        extractor = 'readability';
      }

      let truncated = false;
      if (text.length > limit) {
        text = text.slice(0, limit);
        truncated = true;
      }

      return JSON.stringify({
        url,
        finalUrl: response.url,
        status: response.status,
        extractor,
        truncated,
        length: text.length,
        text
      });
    } catch (error) {
      return JSON.stringify({ error: String(error), url });
    }
  }

  toMarkdown(html) {
    let text = html;
    text = text.replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
      return `[${stripTags(inner)}](${href})`;
    });
    text = text.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => {
      return `\n${'#'.repeat(Number(level))} ${stripTags(inner)}\n`;
    });
    text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${stripTags(inner)}`);
    text = text.replace(/<\/(p|div|section|article)>/gi, '\n\n');
    text = text.replace(/<(br|hr)\s*\/?>/gi, '\n');
    return normalize(stripTags(text));
  }
}

module.exports = {
  WebSearchTool,
  WebFetchTool
};
