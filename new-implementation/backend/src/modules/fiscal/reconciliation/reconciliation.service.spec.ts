import { ConflictException } from '@nestjs/common';
import { ReconciliationService } from './reconciliation.service';

describe('ReconciliationService.requeue', () => {
  const make = (row: Record<string, unknown>) => {
    const repo = { findOneBy: jest.fn().mockResolvedValue(row), update: jest.fn() };
    return { repo, service: new ReconciliationService(repo as never) };
  };

  it('rejects a failed legacy pos row with 409 and leaves it failed', async () => {
    const { repo, service } = make({ id: 'r1', status: 'failed', document_type: 'pos' });
    await expect(service.requeue('c1', 'r1')).rejects.toBeInstanceOf(ConflictException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('requeues a failed invoice row', async () => {
    const { repo, service } = make({ id: 'r2', status: 'failed', document_type: 'invoice' });
    await service.requeue('c1', 'r2');
    expect(repo.update).toHaveBeenCalledWith('r2', expect.objectContaining({ status: 'pending', attempts: 0 }));
  });
});
