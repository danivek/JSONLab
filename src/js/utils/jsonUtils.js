/**
 * JSON Utilities - Core operations for JSON manipulation
 */

const { compare: compareKeys } = new Intl.Collator(undefined, { numeric: true });

const JsonUtils = {
  /**
   * Check that a JavaScript number can hold a number literal without loss
   */
  isExactNumber(source) {
    const value = Number(source);
    const text = String(value);
    return Number.isFinite(value) && (text === source || this.normalizeNumber(source) === this.normalizeNumber(text));
  },

  /**
   * Same text for all the notations of a number: 1.50, 15e-1 and 1.5 give "15e-1"
   */
  normalizeNumber(source) {
    const [, integer, decimals = '', exponent = 0] = source.match(/^[-+]?(\d*)\.?(\d*)(?:e(.+))?$/i);
    const digits = (integer + decimals).replace(/^0+/, '');
    const significant = digits.replace(/0+$/, '');
    if (!significant) return '0';
    return `${significant}e${Number(exponent) - decimals.length + digits.length - significant.length}`;
  },

  /**
   * Raw JSON number: JSON.stringify writes it as is. Old browsers get the rounded number.
   */
  rawNumber(source) {
    return JSON.rawJSON ? JSON.rawJSON(source) : Number(source);
  },

  /**
   * Write a YAML decimal number as JSON: +.5 and 05. are not valid there
   */
  toJsonNumber(source) {
    return source
      .replace(/^\+/, '')
      .replace(/^(-?)0*(?=\d)/, '$1')
      .replace(/^-?(?=\.)/, '$&0')
      .replace(/\.(?!\d)/, '');
  },

  isRawNumber(value) {
    return !!JSON.isRawJSON?.(value);
  },

  /**
   * Check for numbers with many digits or an exponent. The reviver of JSON.parse is slow: use it only for them.
   */
  canRoundNumbers(jsonString) {
    return /(?:^|[\s:,[])-?\d(?:[\d.]{15}|[\d.]*[eE])/.test(jsonString);
  },

  /**
   * Parse JSON and keep the numbers that JavaScript would round, as raw JSON by default
   */
  parse(jsonString, keepNumber = (source) => this.rawNumber(source)) {
    if (!this.canRoundNumbers(jsonString)) return JSON.parse(jsonString);
    return JSON.parse(jsonString, (key, value, context) =>
      typeof value === 'number' && context && !this.isExactNumber(context.source)
        ? keepNumber(context.source)
        : value
    );
  },

  NUMBER_MARK: '\u0000number:',

  /**
   * Parse JSON for a library that does not know raw numbers: they become marked strings
   */
  parseMarked(jsonString) {
    return this.parse(jsonString, (source) => this.NUMBER_MARK + source);
  },

  stringifyMarked(data) {
    const restore = (key, value) =>
      typeof value === 'string' && value.startsWith(this.NUMBER_MARK)
        ? this.rawNumber(value.slice(this.NUMBER_MARK.length))
        : value;
    return JSON.stringify(data, restore, 2);
  },

  /**
   * Digits of each number in a JSON text, by rounded value: null when different numbers have the same one.
   * Empty if JavaScript rounds no number.
   */
  getNumberSources(sourceText) {
    const sources = new Map();
    if (this.canRoundNumbers(sourceText)) {
      JSON.parse(sourceText, (key, value, context) => {
        if (typeof value === 'number' && context) {
          const source = this.isExactNumber(context.source) ? String(value) : context.source;
          sources.set(value, !sources.has(value) || sources.get(value) === source ? source : null);
        }
        return value;
      });
    }
    return sources;
  },

  /**
   * Write a result that comes from parsed JSON, and give the rounded numbers their digits again.
   * isRounded: a number can be wrong, because its source is not known. A query that computes works with
   * rounded numbers, and its result can look like a number of the source.
   */
  stringifyResult(result, sources, canCompute = false) {
    let isRounded = false;
    const restore = (key, value) => {
      if (typeof value !== 'number') return value;
      const source = sources.get(value);
      const isExact = source === String(value);
      const isLarge = Math.abs(value) > Number.MAX_SAFE_INTEGER;
      if (source === null || (canCompute && !isExact && (source || isLarge))) isRounded = true;
      return source && !isExact ? this.rawNumber(source) : value;
    };
    return { text: JSON.stringify(result, sources.size > 0 ? restore : null, 2), isRounded };
  },

  /**
   * Check for text that the user can lose without regret
   */
  isBlank(text) {
    return ['', '{}', '[]'].includes(text.trim());
  },

  getJsPath(pathArray) {
    return pathArray
      .map((key) =>
        typeof key === 'number' || /^\d+$/.test(key)
          ? `[${key}]`
          : /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
            ? `.${key}`
            : `["${String(key).replace(/"/g, '\\"')}"]`
      )
      .join('');
  },

  getJsonPointer(pathArray) {
    return pathArray
      .map((key) => '/' + String(key).replace(/~/g, '~0').replace(/\//g, '~1'))
      .join('');
  },

  /**
   * Split valid JSON into tokens, with the whitespace that formatted text has before each one.
   * Working on the text keeps large numbers and duplicate keys. Escapes such as \\u00e9 become characters.
   */
  tokenize(jsonString, spaces = 2) {
    JSON.parse(jsonString); // throws when the JSON is invalid
    const tokens = [];
    const pattern = /["{}[\],:]|[^\s{}[\],:"]+/g;
    const newLines = [];
    const newLine = () => (newLines[depth] ??= '\n' + ' '.repeat(depth * spaces));
    let depth = 0;
    let previous = '';
    let match;
    while ((match = pattern.exec(jsonString))) {
      let end = pattern.lastIndex;
      let text = match[0];
      if (text === '"') {
        // A loop, because one pattern for the whole string overflows the stack on huge strings
        while (jsonString[end] !== '"') end += jsonString[end] === '\\' ? 2 : 1;
        end++;
        pattern.lastIndex = end;
        text = jsonString.slice(match.index, end);
        // The other escapes are already in the form that JSON.stringify writes
        if (/\\[u/]/.test(text)) {
          // U+2028 and U+2029 stay escaped: editors read them as line ends
          text = JSON.stringify(JSON.parse(text)).replace(
            /[\u2028\u2029]/g,
            (char) => `\\u${char.charCodeAt(0).toString(16)}`
          );
        }
      }
      const opened = previous === '{' || previous === '[';
      let space = '';
      if (text === '}' || text === ']') {
        depth--;
        if (!opened) space = newLine();
      } else if (opened || previous === ',') {
        space = newLine();
      } else if (previous === ':') {
        space = ' ';
      }
      if (text === '{' || text === '[') depth++;
      previous = text;
      tokens.push({ start: match.index, end, text, space });
    }
    return tokens;
  },

  /**
   * Format/beautify JSON with proper indentation
   */
  format(jsonString, spaces = 2) {
    try {
      let result = '';
      for (const { space, text } of this.tokenize(jsonString, spaces)) result += space + text;
      return result;
    } catch (e) {
      throw new Error(`Format error: ${e.message}`, { cause: e });
    }
  },

  /**
   * Whitespace changes that format valid JSON text.
   * Unlike a full replacement, they keep the cursor and the folded blocks of an editor.
   */
  getFormatEdits(jsonString) {
    const edits = [];
    let start = 0;
    const compare = (end, text) => {
      if (jsonString.slice(start, end) !== text) edits.push({ start, end, text });
    };
    for (const token of this.tokenize(jsonString)) {
      compare(token.start, token.space);
      start = token.end;
    }
    compare(jsonString.length, '');
    return edits;
  },

  /**
   * New place of a cursor after format edits. After a value, it stays before the new line end:
   * the user can still be typing a number.
   */
  moveOffset(jsonString, edits, offset) {
    let shift = 0;
    for (const { start, end, text } of edits) {
      if (start > offset || (start === offset && /[^\s{[,:]/.test(jsonString.charAt(offset - 1)))) break;
      if (end >= offset) return start + shift + text.length;
      shift += text.length - (end - start);
    }
    return offset + shift;
  },

  /**
   * Compact JSON by removing whitespace
   */
  compact(jsonString) {
    try {
      let result = '';
      for (const { text } of this.tokenize(jsonString)) result += text;
      return result;
    } catch (e) {
      throw new Error(`Compact error: ${e.message}`, { cause: e });
    }
  },

  /**
   * Validate JSON and return validation result
   */
  validate(jsonString) {
    try {
      JSON.parse(jsonString);
      return { valid: true, error: null };
    } catch (e) {
      // Try to extract line number from error
      const match = e.message.match(/position (\d+)/);
      let line = null;
      if (match) {
        const pos = parseInt(match[1]);
        line = jsonString.substring(0, pos).split('\n').length;
      }
      return {
        valid: false,
        error: e.message,
        line: line,
      };
    }
  },

  /**
   * Repair common JSON issues using jsonrepair library
   * @see https://github.com/josdejong/jsonrepair
   */
  repair(jsonString) {
    try {
      // Use the jsonrepair library (loaded from CDN)
      // Global is exposed as JSONRepair.jsonrepair
      return JSONRepair.jsonrepair(jsonString);
    } catch (e) {
      throw new Error(`Could not repair JSON: ${e.message}`, { cause: e });
    }
  },

  /**
   * Parse JSON safely, returning null on error
   */
  safeParse(jsonString) {
    try {
      return JSON.parse(jsonString);
    } catch {
      return null;
    }
  },

  /**
   * Get type of JSON value
   */
  getType(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (this.isRawNumber(value)) return 'number';
    return typeof value;
  },

  /**
   * Get size info for JSON
   */
  getSize(jsonString) {
    const bytes = new Blob([jsonString]).size;
    const lines = jsonString.split('\n').length;

    let sizeStr;
    if (bytes < 1024) {
      sizeStr = `${bytes} bytes`;
    } else if (bytes < 1024 * 1024) {
      sizeStr = `${(bytes / 1024).toFixed(1)} KB`;
    } else {
      sizeStr = `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    return { bytes, lines, sizeStr };
  },

  /**
   * Deep clone a JSON object
   */
  clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  },


  /**
   * Get JSON path at the specific character offset (for Monaco cursor position).
   */
  getPathAtOffset(jsonString, offset) {
    if (!jsonString || offset < 0) return null;
    if (offset >= jsonString.length) offset = jsonString.length - 1;

    // Simple tokenizer state machine
    let pos = 0;
    let path = []; // Array of keys/indices
    let inString = false;
    let stringStart = -1;
    let isKey = false; // Next string is a key?
    let stack = []; // Stack of contexts: { type: 'object'|'array', count: 0 }
    let lastKey = null;

    // Helper to check if we are at target offset
    const checkOffset = () => pos >= offset;

    while (pos < jsonString.length) {
      const char = jsonString[pos];

      if (inString) {
        if (char === '"') {
          // Count preceding backslashes to handle escaped quotes properly (e.g., \\" is a literal quote, but \\\\" is an escaped backslash followed by a literal quote?) 
          // Actually in JSON, \" is escaped quote. \\ is escaped backslash.
          // So we need to know if the quote is preceded by an ODD number of backslashes.
          let backslashes = 0;
          let p = pos - 1;
          while (p >= 0 && jsonString[p] === '\\') {
            backslashes++;
            p--;
          }

          if (backslashes % 2 === 0) {
            inString = false;
            const val = jsonString.substring(stringStart + 1, pos);

            if (isKey) {
              lastKey = val;
              isKey = false;
            }

            if (checkOffset()) {
              break;
            }
          }
        }
      } else {
        if (checkOffset()) break;

        if (char === '"') {
          inString = true;
          stringStart = pos;
        } else if (char === '{') {
          // Start object
          if (stack.length > 0) {
            const parent = stack[stack.length - 1];
            if (parent.type === 'array') {
              path.push(parent.count);
            } else if (parent.type === 'object' && lastKey !== null) {
              path.push(lastKey);
              lastKey = null;
            }
          }
          stack.push({ type: 'object', count: 0 });
          isKey = true; // Expect key next
        } else if (char === '[') {
          // Start array
          if (stack.length > 0) {
            const parent = stack[stack.length - 1];
            if (parent.type === 'array') {
              path.push(parent.count);
            } else if (parent.type === 'object' && lastKey !== null) {
              path.push(lastKey);
              lastKey = null;
            }
          }
          stack.push({ type: 'array', count: 0 });
        } else if (char === '}') {
          // End object
          if (stack.length > 0) {
            stack.pop();
            path.pop(); // Pop the key that led to this object
            lastKey = null;
          }
        } else if (char === ']') {
          // End array
          if (stack.length > 0) {
            stack.pop();
            path.pop(); // Pop the index that led to this array
            lastKey = null;
          }
        } else if (char === ':') {
          // Colon: key just finished
          // isKey was true, but set to false by string end
        } else if (char === ',') {
          // Comma: next item
          if (stack.length > 0) {
            const current = stack[stack.length - 1];
            if (current.type === 'array') {
              current.count++;
            } else {
              isKey = true; // Next string is key
              lastKey = null;
            }
          }
        }
      }
      pos++;
    }

    // Finalize path based on current state at break
    if (stack.length > 0) {
      const current = stack[stack.length - 1];
      if (current.type === 'array') {
        path.push(current.count);
      } else if (lastKey !== null) {
        path.push(lastKey);
      }
    }

    return path;
  },

  /**
   * Write JSON with sorted keys (deep). An object cannot hold this order: it puts whole-number keys first.
   */
  stringifySorted(value, descending = false, indent = '') {
    const isArray = Array.isArray(value);
    if (!isArray && this.getType(value) !== 'object') return JSON.stringify(value);

    const inner = `${indent}  `;
    const write = (child) => this.stringifySorted(child, descending, inner);
    const items = isArray
      ? value.map(write)
      : Object.keys(value)
          .sort((a, b) => (descending ? compareKeys(b, a) : compareKeys(a, b)))
          .map((key) => `${JSON.stringify(key)}: ${write(value[key])}`);
    const [open, close] = isArray ? '[]' : '{}';
    return items.length === 0
      ? open + close
      : `${open}\n${inner}${items.join(`,\n${inner}`)}\n${indent}${close}`;
  },

  /**
   * Convert JSON data to YAML
   */
  toYaml(obj) {
    if (!window.jsyaml) throw new Error('js-yaml library not loaded');
    const { dump, DUMP_SCHEMA } = window.jsyaml;
    const isInteger = (value) => /^-?\d+$/.test(value.rawJSON);
    const withRawNumbers = (name, accepts) => {
      // The tags of this schema also put quotes around text that YAML 1.1 reads as a number: "12:30"
      const tag = DUMP_SCHEMA.tags.find(({ tagName }) => tagName === `tag:yaml.org,2002:${name}`);
      return {
        ...tag,
        identify: (value) => (this.isRawNumber(value) ? accepts(value) : tag.identify(value)),
        represent: (value) => (this.isRawNumber(value) ? value.rawJSON : tag.represent(value)),
      };
    };
    return dump(obj, {
      schema: DUMP_SCHEMA.withTags(
        withRawNumbers('int', isInteger),
        withRawNumbers('float', (value) => !isInteger(value))
      ),
    });
  },

  /**
   * Convert YAML to data that JSON can store
   */
  fromYaml(yamlString) {
    if (!window.jsyaml) throw new Error('js-yaml library not loaded');
    const { load, CORE_SCHEMA, mapTag, mergeTag, intCoreTag, floatCoreTag } = window.jsyaml;
    const withFallback = (tag, accepts, fallback) => ({
      ...tag,
      resolve: (source, isExplicit) => {
        const value = tag.resolve(source, isExplicit);
        return !tag.checkPattern(source) || accepts(value, source) ? value : fallback(source);
      },
    });
    const toKey = (key) => (this.isRawNumber(key) ? key.rawJSON : key);
    const data = load(yamlString, {
      // The default (10,000) refuses normal files. checkExpandedSize also limits the result.
      maxTotalMergeKeys: 1e6,
      schema: CORE_SCHEMA.withTags(
        // js-yaml 5 no longer merges `<<: *anchor` keys by default
        mergeTag,
        {
          ...mapTag,
          addPair: (map, key, value) => mapTag.addPair(map, toKey(key), value),
          has: (map, key) => mapTag.has(map, toKey(key)),
        },
        withFallback(intCoreTag, Number.isSafeInteger, (source) => this.rawNumber(String(BigInt(source)))),
        withFallback(
          floatCoreTag,
          (value, source) => this.isExactNumber(source),
          // JSON has no .inf and .nan: keep them as text
          (source) => (/\d/.test(source) ? this.rawNumber(this.toJsonNumber(source)) : source)
        )
      ),
    });
    this.checkExpandedSize(data, Math.max(1e7, yamlString.length * 2));
    return data;
  },

  /**
   * JSON has no aliases: a small YAML file can expand to a huge or endless JSON text
   */
  checkExpandedSize(data, limit) {
    let size = 0;
    const pending = [data];
    while (pending.length > 0) {
      const value = pending.pop();
      size += typeof value === 'string' ? value.length + 1 : 1;
      if (size > limit) throw new Error('the aliases expand to too much data');
      if (value !== null && typeof value === 'object') {
        const isArray = Array.isArray(value);
        for (const [key, child] of Object.entries(value)) {
          if (!isArray) size += key.length;
          pending.push(child);
        }
      }
    }
  },
};

// Export for use in other modules
window.JsonUtils = JsonUtils;
