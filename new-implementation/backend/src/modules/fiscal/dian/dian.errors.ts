/**
 * Failures with NO answer from DIAN about the document. A DIAN rejection is not an error: it is a
 * result with `outcome: 'rejected'` and the rule messages. Messages never carry the envelope, the
 * ZIP or the certificate.
 */

/** Network, timeout, HTTP status without a SOAP fault, or a body that is not the expected response. */
export class DianTransportError extends Error {
  constructor(
    readonly kind: 'network' | 'timeout' | 'http' | 'response',
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'DianTransportError';
  }
}

/** SOAP 1.2 fault: the service refused the request itself (security, timestamp, contract...). */
export class DianFaultError extends Error {
  constructor(
    readonly code: string,
    readonly reason: string,
    readonly httpStatus: number,
  ) {
    super(`SOAP fault ${code}: ${reason}`);
    this.name = 'DianFaultError';
  }
}
