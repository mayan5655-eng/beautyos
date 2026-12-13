// lib/protocol-book/ready.ts
//
// Tiny on purpose: the "עוד" sheet imports THIS, not content.ts, so the whole book (hundreds of protocols, three languages)
// never lands in the main app bundle. Must equal bookReady(BOOK); test-protocol-book.ts fails the build if they disagree.
// false = the book's content is not in yet, so no menu entry is shown (standing rule: never show what is not active).
export const PROTOCOL_BOOK_READY: boolean = false;
