import { parseMarkdownDocument, serializeMarkdownDocument } from './mdx';

export function setProjectDraftInSource(
  source: string,
  draft: boolean,
): string {
  const document = parseMarkdownDocument(source);

  return serializeMarkdownDocument(
    { ...document.data, draft },
    document.body,
  );
}
