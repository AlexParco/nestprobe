import { Transport } from '@nestjs/microservices';
import type { TransportType } from '../interfaces/index.js';

/**
 * Maps a NestJS Transport enum value to a nestprobe TransportType string.
 *
 * @param transport - The NestJS Transport enum value.
 * @returns The corresponding TransportType string, or `null` if unknown.
 */
export function resolveTransportType(transport: number | undefined): TransportType | null {
  switch (transport) {
    case Transport.TCP: return 'tcp';
    case Transport.REDIS: return 'redis';
    case Transport.NATS: return 'nats';
    case Transport.MQTT: return 'mqtt';
    case Transport.GRPC: return 'grpc';
    case Transport.KAFKA: return 'kafka';
    case Transport.RMQ: return 'rmq';
    default: return null;
  }
}

/**
 * Returns the standard default port for a given transport type.
 *
 * @param transport - The transport type.
 * @returns Default port number.
 */
export function defaultPort(transport: TransportType): number {
  switch (transport) {
    case 'tcp': return 3001;
    case 'grpc': return 5000;
    case 'redis': return 6379;
    case 'nats': return 4222;
    case 'mqtt': return 1883;
    case 'rmq': return 5672;
    case 'kafka': return 9092;
    default: return 3001;
  }
}
