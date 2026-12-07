/**
 * Minimal YAML syntax highlighting for the compose editor and viewer.
 *
 * Each line is split into tokens in a single pass and every token is HTML-escaped on its
 * own, so markup inserted for one token can never be matched again by another rule.
 * (The previous regex chain re-matched quotes inside its own `class="..."` attributes,
 * which broke the HTML and let crafted comments reach attribute context.)
 */

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function span(kind: string, text: string): string {
  return `<span class="yaml-${kind}">${escapeHtml(text)}</span>`;
}

/** Index of a `#` that starts a comment (at line start or after whitespace, outside quotes), or -1. */
function commentStart(line: string): number {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return i;
    }
  }
  return -1;
}

const VALUE_TOKEN = /("(?:[^"\\]|\\.)*"?|'(?:[^']|'')*'?)|\b(true|false|yes|no|on|off|null)\b|(\b\d+(?:\.\d+)?\b)/gi;

function highlightValue(text: string): string {
  let out = '';
  let last = 0;
  for (const match of text.matchAll(VALUE_TOKEN)) {
    const index = match.index ?? 0;
    out += escapeHtml(text.slice(last, index));
    if (match[1] !== undefined) out += span('string', match[0]);
    else if (match[2] !== undefined) out += span('bool', match[0]);
    else out += span('number', match[0]);
    last = index + match[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

export function highlightYamlLine(line: string): string {
  const hash = commentStart(line);
  const code = hash >= 0 ? line.slice(0, hash) : line;
  const comment = hash >= 0 ? line.slice(hash) : '';

  let html = '';
  const key = /^(\s*(?:-\s+)?)([A-Za-z0-9_.-]+)(\s*:)(?=\s|$)/.exec(code);
  if (key) {
    html += escapeHtml(key[1] || '') + span('key', key[2]) + escapeHtml(key[3]);
    html += highlightValue(code.slice(key[0].length));
  } else {
    html += highlightValue(code);
  }
  if (comment) html += span('comment', comment);
  return html;
}

export function highlightYaml(input: string): string {
  return input.split('\n').map(highlightYamlLine).join('\n');
}
