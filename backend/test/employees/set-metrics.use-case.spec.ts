import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { SetEmployeeMetricsUseCase } from 'src/employees/application/set-metrics.use-case';

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  expect(error.getResponse()).toMatchObject({ code });
};

const member = (overrides = {}) => ({
  user_id: 'u2', email: 'e@acme.com', first_name: 'Ana', last_name: 'Paz',
  role: 'employee', is_active: true, store_ids: ['s1'], permissions: [], ...overrides,
});

describe('SetEmployeeMetricsUseCase', () => {
  const repository = { findMember: jest.fn(), setMetrics: jest.fn() };
  const useCase = () => new SetEmployeeMetricsUseCase(repository as any);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('debe fallar con EMPLOYEE_NOT_FOUND si no es miembro del tenant', async () => {
    repository.findMember.mockResolvedValue(null);

    await expectCode(useCase().execute('t1', 'u2', true), NotFoundException, 'EMPLOYEE_NOT_FOUND');
    expect(repository.setMetrics).not.toHaveBeenCalled();
  });

  it('debe fallar con EMPLOYEE_NOT_EDITABLE si el objetivo no es un empleado', async () => {
    repository.findMember.mockResolvedValue(member({ role: 'owner' }));

    await expectCode(useCase().execute('t1', 'u2', true), ForbiddenException, 'EMPLOYEE_NOT_EDITABLE');
    expect(repository.setMetrics).not.toHaveBeenCalled();
  });

  it('debe habilitar metrics:read y devolver el empleado actualizado', async () => {
    repository.findMember.mockResolvedValue(member());
    repository.setMetrics.mockResolvedValue(member({ permissions: ['metrics:read'] }));

    await expect(useCase().execute('t1', 'u2', true)).resolves.toEqual(member({ permissions: ['metrics:read'] }));
    expect(repository.setMetrics).toHaveBeenCalledWith('t1', 'u2', true);
  });

  it('debe revocar metrics:read y devolver el empleado actualizado', async () => {
    repository.findMember.mockResolvedValue(member({ permissions: ['metrics:read'] }));
    repository.setMetrics.mockResolvedValue(member());

    await expect(useCase().execute('t1', 'u2', false)).resolves.toEqual(member());
    expect(repository.setMetrics).toHaveBeenCalledWith('t1', 'u2', false);
  });

  it('debe resolver el permiso dentro del tenant del actor', async () => {
    repository.findMember.mockResolvedValue(member());
    repository.setMetrics.mockResolvedValue(member({ permissions: ['metrics:read'] }));

    await useCase().execute('t9', 'u2', true);

    expect(repository.findMember).toHaveBeenCalledWith('t9', 'u2');
    expect(repository.setMetrics).toHaveBeenCalledWith('t9', 'u2', true);
  });
});
