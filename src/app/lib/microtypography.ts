type MicrocopyOptions = {
  keepWidow?: boolean;
};

const NBSP = '\u00A0';

const normalizeSmartQuotes = (value: string): string => {
  let openDouble = true;
  let openSingle = true;
  let result = '';

  for (let index = 0; index < value.length; index += 1) {
    const current = value[index];
    if (current === '"') {
      result += openDouble ? '“' : '”';
      openDouble = !openDouble;
      continue;
    }

    if (current === '\'') {
      const prev = value[index - 1] ?? '';
      const next = value[index + 1] ?? '';
      const isContraction = /[0-9A-Za-z]/.test(prev) && /[0-9A-Za-z]/.test(next);
      if (isContraction) {
        result += '’';
      } else {
        result += openSingle ? '‘' : '’';
        openSingle = !openSingle;
      }
      continue;
    }

    result += current;
  }

  return result;
};

const normalizeDashesAndEllipsis = (value: string): string =>
  value
    .replace(/\s--\s/g, ' — ')
    .replace(/\s-\s/g, ' — ')
    .replace(/\.\.\./g, '…');

const normalizeSpaces = (value: string): string =>
  value
    .replace(/(\d)\s+(min|mins|ms|s|sec|secs|px|%|°c|°f)\b/gi, `$1${NBSP}$2`)
    .replace(/\s+([!?;:])/g, '$1');

export const preventWidow = (value: string): string => {
  const trimmed = value.trimEnd();
  const lastSpaceIndex = trimmed.lastIndexOf(' ');
  if (lastSpaceIndex <= 0) return trimmed;
  return `${trimmed.slice(0, lastSpaceIndex)}${NBSP}${trimmed.slice(lastSpaceIndex + 1)}`;
};

export const formatMicrocopy = (value: string, options: MicrocopyOptions = {}): string => {
  const shouldKeepWidow = options.keepWidow ?? true;
  const normalized = normalizeSpaces(normalizeDashesAndEllipsis(normalizeSmartQuotes(value)));
  return shouldKeepWidow ? preventWidow(normalized) : normalized;
};
