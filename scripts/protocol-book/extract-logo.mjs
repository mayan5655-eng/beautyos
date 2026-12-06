// scripts/protocol-book/extract-logo.mjs
//
// Pulls the Kalmea logo out of the approved prototype (protocol-book.html, where it is a base64 data: URL) and writes it to
// public/protocol-book/kalmea-logo.jpg, the file the book's cover loads. Run once when the prototype's content is moved in:
//   node scripts/protocol-book/extract-logo.mjs ~/Downloads/protocol-book.html
// Takes the FIRST data:image/jpeg (or png/webp) in the file. Refuses anything that does not decode to an image.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/protocol-book/extract-logo.mjs <protocol-book.html>'); process.exit(2); }
const html = readFileSync(src, 'utf8');
const m = html.match(/data:image\/(jpe?g|png|webp);base64,([A-Za-z0-9+/=\s]+)/);
if (!m) { console.error('no base64 image found in', src); process.exit(1); }
const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
if (!isJpeg && !isPng && buf.subarray(8, 12).toString() !== 'WEBP') { console.error('decoded bytes are not an image'); process.exit(1); }
if (!isJpeg) console.warn(`note: the logo is ${m[1]}, not JPEG; saved as-is under the .jpg name (browsers sniff it). Convert if a strict JPEG is needed.`);
mkdirSync('public/protocol-book', { recursive: true });
writeFileSync('public/protocol-book/kalmea-logo.jpg', buf);
console.log(`wrote public/protocol-book/kalmea-logo.jpg (${buf.length} bytes)`);
