import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { OrderIdParamDto } from './order-id-param.dto';

function parse(params: Record<string, unknown>): Promise<unknown> {
  return createValidationPipe().transform(params, { type: 'param', metatype: OrderIdParamDto });
}

describe('OrderIdParamDto', () => {
  it.each(['7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11', '7D1F0C2E-5B7A-4C1E-9A3F-2F6B8F0D9A11'])('accepts %s', async (orderId) => {
    await expect(parse({ orderId })).resolves.toEqual({ orderId });
  });

  it.each(['42', 'not-a-uuid', '7d1f0c2e5b7a4c1e9a3f2f6b8f0d9a11', '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a1'])(
    'rejects %s with 400 VALIDATION_FAILED for orderId',
    async (orderId) => {
      const error = await parse({ orderId }).catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(ProblemException);
      const problem = error as ProblemException;
      expect(problem.getStatus()).toBe(400);
      expect(problem.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(problem.problemOptions.errors).toEqual([{ field: 'orderId', message: expect.any(String) }]);
    },
  );
});
