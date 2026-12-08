// Shared by the library's add box, the Store search and the main process.

/**
 * Accepts anything a person might paste and returns the numeric project ID, or null.
 * Examples: "104", "https://scratch.mit.edu/projects/104/", "scratch.mit.edu/projects/104/editor",
 * "https://turbowarp.org/104?fps=60", "turbowarp.org/editor#104"
 */
export function parseProjectInput(input: string): string | null {
  const text = input.trim();
  if (/^\d{1,12}$/.test(text)) return text;

  const patterns = [
    /scratch\.mit\.edu\/projects\/(\d{1,12})/i,
    /turbowarp\.org\/(?:editor|fullscreen|embed)?[#/]?(\d{1,12})(?:[/?#]|$)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return null;
}
