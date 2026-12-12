import { DianFaultError, DianTransportError } from './dian.errors';
import {
  outcomeOf,
  parseStatus,
  parseUpload,
  parseZipStatus,
  resultElement,
} from './dian.response';
import * as t from './dian.test-data.spec-util';

/** All response bodies are SYNTHETIC (see dian.test-data.spec-util.ts). */
const zip = (body: string) =>
  parseZipStatus(resultElement(body, 200, 'GetStatusZip'));
const upload = (body: string) =>
  parseUpload(resultElement(body, 200, 'SendTestSetAsync'));

describe('DIAN response parsing', () => {
  it('a received upload gives the ZipKey and no messages', () => {
    expect(upload(t.RECEIVED)).toEqual({
      outcome: 'received',
      zipKey: t.ZIP_KEY,
      messages: [],
    });
  });

  it('a rejected upload gives the initial-validation messages (lower-case element names)', () => {
    expect(upload(t.UPLOAD_REJECTED)).toEqual({
      outcome: 'rejected',
      zipKey: null,
      messages: [
        { fileName: 'fv.xml', message: 'SYNTHETIC initial validation error' },
      ],
    });
  });

  it('a test set is accepted by StatusCode 2 although IsValid is false', () => {
    const [s] = zip(t.zipStatusResponse(t.SET_ACCEPTED));
    expect(s).toMatchObject({
      outcome: 'accepted',
      statusCode: '2',
      isValid: false,
      documentKey: 'abc123',
      fileName: 'fv.xml',
    });
  });

  it('00 is accepted even with notification rules', () => {
    const [s] = zip(
      t.zipStatusResponse({
        code: '00',
        isValid: true,
        rules: ['Regla: FAJ40, Notificación: x'],
      }),
    );
    expect(s).toMatchObject({
      outcome: 'accepted',
      isValid: true,
      errorMessages: ['Regla: FAJ40, Notificación: x'],
    });
  });

  it('a batch still being validated is pending', () => {
    const [s] = zip(t.zipStatusResponse(t.PENDING));
    expect(s).toMatchObject({ outcome: 'pending', statusCode: null });
  });

  it('a rejection keeps every rule message', () => {
    const [s] = zip(t.zipStatusResponse(t.REJECTED));
    expect(s.outcome).toBe('rejected');
    expect(s.errorMessages).toEqual(t.REJECTED.rules);
  });

  it('reads SendBillSyncResult and one DianResponse per document of a ZIP', () => {
    expect(
      parseStatus(
        resultElement(t.billSyncResponse(t.REJECTED), 200, 'SendBillSync'),
      ).outcome,
    ).toBe('rejected');
    expect(
      zip(t.zipStatusResponse(t.SET_ACCEPTED, t.REJECTED)).map(
        (s) => s.outcome,
      ),
    ).toEqual(['accepted', 'rejected']);
  });

  it.each([
    ['66', '', 'not_found'],
    ['90', '', 'not_found'],
    ['2', 'Set de prueba no se encuentra Aceptado', 'unknown'],
    [
      '2',
      'Set de prueba con identificador X no se encuentra registrado para realizar proceso de habilitación.',
      'rejected',
    ],
    ['2', '', 'unknown'],
    ['0', '', 'unknown'],
    [null, '', 'unknown'],
  ])('StatusCode %s "%s" is %s', (code, text, expected) => {
    expect(outcomeOf(code as string | null, text as string)).toBe(expected);
  });

  it('a SOAP fault wins over the HTTP status', () => {
    const call = () => resultElement(t.faultResponse, 500, 'GetStatusZip');
    expect(call).toThrow(DianFaultError);
    expect(call).toThrow(
      'SOAP fault s:Sender a:InvalidSecurity: SYNTHETIC security fault',
    );
  });

  it.each([
    [503, '<html>unavailable</html>', 'http'],
    [500, '', 'http'],
    [200, '<html>ok?</html>', 'response'],
    [200, t.soap('<Other/>'), 'response'],
    [
      200,
      `<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>${t.RECEIVED}`,
      'response',
    ],
  ])(
    'HTTP %s with an unusable body is a %s transport error',
    (status, body, kind) => {
      let caught: unknown;
      try {
        resultElement(body as string, status as number, 'SendTestSetAsync');
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(DianTransportError);
      expect(caught).toMatchObject({ kind, httpStatus: status });
    },
  );

  it('a GetStatusZip answer without any DianResponse is an error', () => {
    expect(() => zip(t.zipStatusResponse())).toThrow('no DianResponse');
  });
});
