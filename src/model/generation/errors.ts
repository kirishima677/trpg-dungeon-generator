/** Stable boundary codes. Callers never branch on translated message text. */
export class GenerationInputError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "GenerationInputError";
    this.code = code;
  }
}
