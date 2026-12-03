import LinkifyIt from "linkify-it";

const recognizer = new LinkifyIt();
export function linksIn(text: string) {
  // linkify-it normally requires a word boundary. Chinese sentences often
  // run directly into an explicit web address.
  const matches = [...(recognizer.match(text) ?? [])];
  for (const start of text.matchAll(/https?:\/\//gi)) {
    const index = start.index;
    if (matches.some(link => index >= link.index && index < link.lastIndex)) continue;
    const match = recognizer.matchAtStart(text.slice(index));
    if (match) matches.push({ ...match, index, lastIndex: index + match.lastIndex });
  }
  return matches.sort((a, b) => a.index - b.index);
}

export function proseWithoutLinks(text: string): string {
  let offset = 0;
  const parts = [];
  for (const link of linksIn(text)) {
    parts.push(text.slice(offset, link.index));
    offset = link.lastIndex;
  }
  return [...parts, text.slice(offset)].join(" ").trim();
}

export async function translateKeepingLinks(
  text: string,
  translate: (prose: string) => Promise<string>
): Promise<string> {
  const parts: string[] = [];
  let offset = 0;
  async function appendProse(prose: string) {
    const trimmed = prose.trim();
    if (!/\p{L}/u.test(trimmed)) {
      parts.push(prose);
      return;
    }
    const start = prose.indexOf(trimmed);
    parts.push(prose.slice(0, start), (await translate(trimmed)).trim(), prose.slice(start + trimmed.length));
  }
  for (const match of linksIn(text)) {
    await appendProse(text.slice(offset, match.index));
    parts.push(text.slice(match.index, match.lastIndex));
    offset = match.lastIndex;
  }
  await appendProse(text.slice(offset));
  return parts.join("");
}
