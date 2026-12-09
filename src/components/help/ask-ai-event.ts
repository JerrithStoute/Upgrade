/** Opens Ask AI with a question already asked (Help's search box sends its question here). */
export const ASK_AI = "ask-ai";
export const askAi = (question: string) => window.dispatchEvent(new CustomEvent<string>(ASK_AI, { detail: question }));
