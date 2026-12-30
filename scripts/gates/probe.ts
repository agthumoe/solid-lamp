import { connect } from 'node:net';

/**
 * True when Redis answers a PING at `host:port`. An open port is not enough: Docker's proxy
 * accepts connections even when a VPN or firewall drops the traffic behind it, and clients then
 * wait forever.
 */
export function redisAnswers(address: string, timeoutMs: number): Promise<boolean> {
  const split = address.lastIndexOf(':');
  return new Promise((done) => {
    const socket = connect(Number(address.slice(split + 1)), address.slice(0, split));
    const finish = (answered: boolean) => {
      clearTimeout(timer);
      socket.destroy();
      done(answered);
    };
    const timer = setTimeout(finish, timeoutMs, false);
    socket.on('connect', () => socket.write('PING\r\n'));
    socket.on('data', (data) => finish(data.toString('utf8').startsWith('+PONG')));
    socket.on('error', () => finish(false));
    socket.on('close', () => finish(false));
  });
}
