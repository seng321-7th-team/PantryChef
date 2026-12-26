import { contractErrorCodes } from '../../../test/support/contract-operations';
import { ErrorCode, problemTypeFor } from './error-code';

describe('ErrorCode', () => {
  it('has the codes of `ErrorCode` in api/openapi.yaml, in the same order', () => {
    expect(Object.values(ErrorCode)).toEqual(contractErrorCodes());
    expect(Object.entries(ErrorCode).filter(([key, value]) => key !== value)).toEqual([]);
  });

  it('gives each code a relative problem type, as in the contract examples', () => {
    expect(problemTypeFor(ErrorCode.LATE_CANCEL_NOT_PERMITTED)).toBe('/problems/late-cancel-not-permitted');
    expect(problemTypeFor(ErrorCode.CLIENT_ERROR)).toBe('/problems/client-error');
  });
});
