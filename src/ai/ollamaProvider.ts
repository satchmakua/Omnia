// Opt-in provider backed by a local Ollama server (OpenAI-compatible API). Async
// only — it has no `completeSync`, so the in-sim path treats it as off-the-hot-path
// work (see AIRunner) and records responses for deterministic replay. Not exercised
// in tests/CI (no network); selected via config when the user runs a real model.
import type { AIProvider } from './provider.ts';
import { embedText } from './provider.ts';

/** Where the Ollama server is, and which model to ask. */
export interface OllamaOptions {
  baseUrl: string;
  model: string;
}

/** An `AIProvider` backed by an Ollama server's OpenAI-compatible chat endpoint (async only). */
export class OllamaProvider implements AIProvider {
  readonly name = 'ollama';
  /**
   * Create a provider for one server and model.
   *
   * @param opts - The server's URL and the model.
   */
  constructor(private readonly opts: OllamaOptions) {}

  /**
   * Ask the model for a completion.
   *
   * @param prompt - The prompt.
   * @returns The model's reply.
   */
  async complete(prompt: string): Promise<string> {
    const res = await fetch(`${this.opts.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.opts.model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        temperature: 0.8,
        max_tokens: 60,
      }),
    });
    if (!res.ok) throw new Error(`Ollama ${res.status}`);
    const data = await res.json() as { choices?: { message?: { content?: string } }[] };
    return (data.choices?.[0]?.message?.content ?? '').trim();
  }

  /**
   * Real embeddings are a refinement (backlog); the deterministic hash embed is
   * adequate for relevance ranking and keeps memory retrieval model-independent.
   *
   * @param text - The text to embed.
   * @returns A unit vector.
   */
  embed(text: string): number[] {
    return embedText(text);
  }
}
