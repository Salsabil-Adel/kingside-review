export function chooseEngineFiles(files: string[]): { script: string; wasm: string | null; flavor: string } | null;
export function listFiles(dir: string, depth?: number, prefix?: string): string[];
