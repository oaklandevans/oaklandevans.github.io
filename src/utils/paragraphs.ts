export const paragraphs: string[] = [
  // section 1 (JavaScript): add up a list, skipping some items
  "function countFish(ponds) {\n" +
  "let total = 0;\n" +
  "for (let i = 0; i < ponds.length; i++) {\n" +
  "if (ponds[i].frozen === true)\n" +
  "continue;\n" +
  "total += ponds[i].fish;\n" +
  "}\n" +
  "return total + \" fish found\";\n" +
  "}",
  // section 2 (JavaScript): build a list and print it with a template string
  "const packLunch = (day) => {\n" +
  "const box = ['apple', 'water'];\n" +
  "if (day !== 'Friday') {\n" +
  "box.push('sandwich');\n" +
  "} else {\n" +
  "box.push('pizza', 'cookie');\n" +
  "}\n" +
  "return `${day}: ${box.join(' + ')}`;\n" +
  "};",
  // section 3 (JavaScript): commonly used debounce utility
  "function debounce(fn, wait, immediate) {\n" +
  "let timeout;\n" +
  "return function(...args) {\n" +
  "const callNow = immediate && !timeout;\n" +
  "clearTimeout(timeout);\n" +
  "timeout = setTimeout(() => {\n" +
  "timeout = null;\n" +
  "if (!immediate) fn.apply(this, args);\n" +
  "}, wait);\n" +
  "if (callNow) fn.apply(this, args);\n" +
  "}\n" +
  "}",
  // section 4 (JavaScript): memoize utility with optional resolver
  "function memoize(fn, resolver) {\n" +
  "const cache = new Map();\n" +
  "return function(...args) {\n" +
  "const key = resolver ? resolver.apply(this, args) : args[0];\n" +
  "if (cache.has(key)) return cache.get(key);\n" +
  "const result = fn.apply(this, args);\n" +
  "cache.set(key, result);\n" +
  "return result;\n" +
  "};\n" +
  "}",
]

