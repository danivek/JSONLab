/**
 * JSON Utilities - Core operations for JSON manipulation
 */

const JsonUtils = {
  /**
   * Check that a JavaScript number can hold a number literal without loss
   */
  isExactNumber(source) {
    const value = Number(source);
    const digits = source.replace(/e.*/i, '').replace(/\D/g, '').length;
    return String(value) === source || (Number.isFinite(value) && digits <= 15);
  },

  /**
   * Raw JSON number: JSON.stringify writes it as is. Old browsers get the rounded number.
   */
  rawNumber(source) {
    return JSON.rawJSON ? JSON.rawJSON(source) : Number(source);
  },

  isRawNumber(value) {
    return !!JSON.isRawJSON?.(value);
  },

  /**
   * Parse JSON and keep the numbers that JavaScript would round as raw JSON
   */
  parse(jsonString) {
    return JSON.parse(jsonString, (key, value, context) =>
      typeof value === 'number' && context && !this.isExactNumber(context.source)
        ? this.rawNumber(context.source)
        : value
    );
  },

  /**
   * Split valid JSON into strings, punctuation and literals.
   * Working on the text keeps large numbers and duplicate keys.
   */
  tokenize(jsonString) {
    JSON.parse(jsonString); // throws when the JSON is invalid
    const tokens = [];
    const pattern = /["{}[\],:]|[^\s{}[\],:"]+/g;
    let match;
    while ((match = pattern.exec(jsonString))) {
      let end = pattern.lastIndex;
      if (match[0] === '"') {
        // A loop, because one pattern for the whole string overflows the stack on huge strings
        while (jsonString[end] !== '"') end += jsonString[end] === '\\' ? 2 : 1;
        end++;
        pattern.lastIndex = end;
      }
      tokens.push(jsonString.slice(match.index, end));
    }
    return tokens;
  },

  /**
   * Format/beautify JSON with proper indentation
   */
  format(jsonString, spaces = 2) {
    try {
      let depth = 0;
      let previous = '';
      let result = '';
      const newLine = () => '\n' + ' '.repeat(depth * spaces);
      for (const token of this.tokenize(jsonString)) {
        const opened = previous === '{' || previous === '[';
        if (token === '}' || token === ']') {
          depth--;
          if (!opened) result += newLine();
        } else if (opened || previous === ',') {
          result += newLine();
        }
        result += token === ':' ? ': ' : token;
        if (token === '{' || token === '[') depth++;
        previous = token;
      }
      return result;
    } catch (e) {
      throw new Error(`Format error: ${e.message}`, { cause: e });
    }
  },

  /**
   * Compact JSON by removing whitespace
   */
  compact(jsonString) {
    try {
      return this.tokenize(jsonString).join('');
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
   * Sort object keys alphabetically (deep)
   */
  sortKeys(obj, descending = false) {
    if (Array.isArray(obj)) {
      return obj.map((item) => this.sortKeys(item, descending));
    }

    if (this.getType(obj) === 'object') {
      const sorted = Object.create(null); // accepts a "__proto__" key
      Object.keys(obj)
        .sort((a, b) => {
          if (descending) {
            return b.localeCompare(a);
          }
          return a.localeCompare(b);
        })
        .forEach((key) => {
          sorted[key] = this.sortKeys(obj[key], descending);
        });
      return sorted;
    }

    return obj;
  },

  /**
   * Convert JSON data to YAML
   */
  toYaml(obj) {
    if (!window.jsyaml) throw new Error('js-yaml library not loaded');
    const { dump, DUMP_SCHEMA, intCoreTag, floatCoreTag } = window.jsyaml;
    const isInteger = (value) => /^-?\d+$/.test(value.rawJSON);
    const withRawNumbers = (tag, accepts) => ({
      ...tag,
      identify: (value) => (this.isRawNumber(value) ? accepts(value) : tag.identify(value)),
      represent: (value) => (this.isRawNumber(value) ? value.rawJSON : tag.represent(value)),
    });
    return dump(obj, {
      schema: DUMP_SCHEMA.withTags(
        withRawNumbers(intCoreTag, isInteger),
        withRawNumbers(floatCoreTag, (value) => !isInteger(value))
      ),
    });
  },

  /**
   * Convert YAML to data that JSON can store
   */
  fromYaml(yamlString) {
    if (!window.jsyaml) throw new Error('js-yaml library not loaded');
    const { load, CORE_SCHEMA, mergeTag, intCoreTag, floatCoreTag } = window.jsyaml;
    const data = load(yamlString, {
      schema: CORE_SCHEMA.withTags(
        // js-yaml 5 no longer merges `<<: *anchor` keys by default
        mergeTag,
        {
          ...intCoreTag,
          resolve: (source, isExplicit) => {
            const value = intCoreTag.resolve(source, isExplicit);
            return typeof value !== 'number' || Number.isSafeInteger(value)
              ? value
              : this.rawNumber(String(BigInt(source)));
          },
        },
        {
          ...floatCoreTag,
          // JSON has no .inf and .nan: keep them as text
          resolve: (source, isExplicit) => {
            const value = floatCoreTag.resolve(source, isExplicit);
            return typeof value !== 'number' || Number.isFinite(value) ? value : source;
          },
        }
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
        for (const [key, child] of Object.entries(value)) {
          size += key.length;
          pending.push(child);
        }
      }
    }
  },
};

// Export for use in other modules
window.JsonUtils = JsonUtils;
