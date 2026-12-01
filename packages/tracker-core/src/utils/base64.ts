/**
 * Base64 of a string's UTF-8 bytes — what `Buffer.from(text, "utf-8").toString("base64")` returns —
 * using the browser's own btoa. Calling Node's Buffer made Parcel bundle a 26.6 KB polyfill into
 * index.js, more than half of the script every client page downloads, to encode an appId and a
 * hostname. The custom-tag files are named by this value, so it has to match Buffer exactly
 * (test/base64.test.ts).
 *
 * encodeURIComponent writes each non-ASCII character as its UTF-8 bytes (%XX); turning those back
 * into single characters gives the byte string btoa encodes.
 */
export const toBase64 = (text: string): string => {
  try {
    return btoa(
      encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))),
    );
  } catch {
    // Only a lone surrogate gets here (encodeURIComponent's URIError), and neither caller can produce
    // one: URLSearchParams and location.hostname always hand back well-formed strings. No custom-tag
    // file is named after one either, so answer a name no file has rather than throw into the tag.
    return "";
  }
};
