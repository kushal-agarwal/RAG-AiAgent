import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

// ─── Singleton model instances ────────────────────────────────────────────────
// Created once per server process. Never recreated between requests.
let chatModelInstance: ChatGoogleGenerativeAI | null = null;
let embeddingModelInstance: GoogleGenerativeAIEmbeddings | null = null;

// ─── Shared retry counter ─────────────────────────────────────────────────────
// Agents read this after each operation to update GraphState.apiUsage.retriesTotal.
let _retriesTotal = 0;
export function getRetriesTotal(): number { return _retriesTotal; }
export function resetRetriesTotal(): void { _retriesTotal = 0; }

// ─── Exponential backoff retry ────────────────────────────────────────────────

/**
 * Runs `fn` up to `retries` times, doubling the delay on each failure.
 * Increments the shared `_retriesTotal` counter on each failed attempt
 * so callers can surface retry count in GraphState.apiUsage.
 *
 * Rethrows the last error after all attempts are exhausted.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  baseDelayMs = 1000
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      _retriesTotal++;
      const isLast = attempt === retries;
      const backoffMs = baseDelayMs * Math.pow(2, attempt - 1); // 1 s → 2 s → 4 s

      console.warn(
        `[Gemini] Attempt ${attempt}/${retries} failed` +
        `${isLast ? " (giving up)" : ` — retrying in ${backoffMs}ms`}:`,
        (error as Error).message ?? error
      );

      if (!isLast) {
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  throw lastError;
}

// ─── Singleton accessors ──────────────────────────────────────────────────────

/**
 * Returns the singleton ChatGoogleGenerativeAI (Gemini 2.5 Flash) instance.
 * Initialised lazily on first call; reused on every subsequent call.
 */
export function getChatModel(): ChatGoogleGenerativeAI {
  if (!chatModelInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("Missing GEMINI_API_KEY environment variable.");

    chatModelInstance = new ChatGoogleGenerativeAI({
      apiKey,
      modelName: "gemini-2.5-flash",
      maxRetries: 0,            // Retries are handled by our own withRetry wrapper
      maxOutputTokens: 2048,
      temperature: 0.1,         // Low temperature for grounded educational answers
    } as any);
  }
  return chatModelInstance;
}

/**
 * Returns the singleton GoogleGenerativeAIEmbeddings instance.
 * Initialised lazily on first call; reused on every subsequent call.
 */
export function getEmbeddingModel(): GoogleGenerativeAIEmbeddings {
  if (!embeddingModelInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("Missing GEMINI_API_KEY environment variable.");

    embeddingModelInstance = new GoogleGenerativeAIEmbeddings({
      apiKey,
      modelName: "text-embedding-004",
      maxRetries: 0,            // Retries handled by our own withRetry wrapper
    } as any);
  }
  return embeddingModelInstance;
}

// ─── Public helpers ───────────────────────────────────────────────────────────

/**
 * Embeds a batch of text chunks in a SINGLE Gemini API call.
 * Always uses the shared singleton model; never creates a duplicate instance.
 *
 * @returns 2-D array of embedding vectors, one per chunk.
 */
export async function embedBatch(chunks: string[]): Promise<number[][]> {
  const model = getEmbeddingModel();
  return withRetry(() => model.embedDocuments(chunks));
}

/**
 * Embeds a single query string for retrieval.
 */
export async function embedQuery(query: string): Promise<number[]> {
  const model = getEmbeddingModel();
  return withRetry(() => model.embedQuery(query));
}

/**
 * Generates EXACTLY ONE structured response from Gemini 2.5 Flash.
 * The caller is responsible for not invoking this more than once per user query.
 *
 * @param systemInstruction - System-level grounding instruction
 * @param userMessage       - The user-facing prompt (query + retrieved context)
 * @param json              - If true, asks Gemini to respond in valid JSON
 * @returns Raw string content from the model
 */
export async function generateOnce(
  systemInstruction: string,
  userMessage: string,
  json = true
): Promise<string> {
  const model = getChatModel();

  return withRetry(async () => {
    const response = await model.invoke(
      [
        { role: "system", content: systemInstruction },
        { role: "user",   content: userMessage },
      ],
      json ? ({ responseMimeType: "application/json" } as any) : undefined
    );
    return response.content as string;
  });
}

/**
 * Estimates the token count for a block of text using the chat model.
 */
export async function countTokens(text: string): Promise<number> {
  const model = getChatModel();
  return withRetry(() => model.getNumTokens(text));
}

/**
 * Streams response chunks from Gemini 2.5 Flash.
 */
export async function* streamResponse(
  systemInstruction: string,
  userMessage: string
): AsyncGenerator<string, void, unknown> {
  const model = getChatModel();
  const stream = await model.stream([
    { role: "system", content: systemInstruction },
    { role: "user",   content: userMessage },
  ]);

  for await (const chunk of stream) {
    if (chunk.content) yield chunk.content as string;
  }
}
