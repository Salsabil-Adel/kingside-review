/**
 * A TEST DOUBLE for the engine pipe. It answers with scripted UCI lines.
 * It is NOT an engine and produces no analysis of its own: tests that use it
 * check OUR protocol handling only. Real Stockfish is checked by the in-app self-test.
 */
import type { EngineTransport } from '../../src/engine/UciEngine';

export const handshake = (cmd: string): string[] =>
  cmd === 'uci' ? ['id name TestEngine 1.0 (scripted)', 'id author nobody', 'uciok'] : cmd === 'isready' ? ['readyok'] : [];

export class ScriptedTransport implements EngineTransport {
  sent: string[] = [];
  terminated = false;
  private msg: (l: string) => void = () => {};
  private err: (m: string) => void = () => {};
  private readonly respond: (cmd: string) => string[];

  constructor(respond: (cmd: string) => string[] = handshake) {
    this.respond = respond;
  }
  send(cmd: string): void {
    this.sent.push(cmd);
    for (const line of this.respond(cmd)) this.msg(line); // replies instantly (synchronously)
  }
  onMessage(h: (l: string) => void): void {
    this.msg = h;
  }
  onError(h: (m: string) => void): void {
    this.err = h;
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(line: string): void {
    this.msg(line);
  }
  fail(message: string): void {
    this.err(message);
  }
}
