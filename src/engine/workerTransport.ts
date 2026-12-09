import type { EngineTransport } from './UciEngine';

/** Runs an engine script in a Web Worker and speaks UCI text over postMessage. */
export class WorkerTransport implements EngineTransport {
  private readonly worker: Worker;

  constructor(scriptUrl: string) {
    this.worker = new Worker(scriptUrl);
  }

  onMessage(handler: (line: string) => void): void {
    this.worker.onmessage = (e: MessageEvent) => {
      const d: unknown = e.data;
      const text = typeof d === 'string' ? d : typeof (d as { data?: unknown } | null)?.data === 'string' ? ((d as { data: string }).data) : null;
      if (text === null) return;
      for (const line of text.split('\n')) if (line.trim() !== '') handler(line.trim());
    };
  }

  onError(handler: (message: string) => void): void {
    this.worker.onerror = (e: ErrorEvent) => {
      handler(e.message ? `The engine worker failed: ${e.message}` : 'The engine worker failed to load or crashed (see the browser console).');
    };
    this.worker.onmessageerror = () => handler('The engine sent a message the browser could not read.');
  }

  send(command: string): void {
    this.worker.postMessage(command);
  }

  terminate(): void {
    this.worker.terminate();
  }
}
