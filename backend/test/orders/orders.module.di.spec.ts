import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { OrdersModule } from 'src/orders/orders.module';
import { PaymentsModule } from 'src/payments/payments.module';

// @nestjs/typeorm se distribuye como ESM y Jest no lo carga: se reemplaza por un forFeature minimo.
jest.mock('@nestjs/typeorm', () => {
  const { Inject } = require('@nestjs/common');
  const { DataSource: TypeOrmDataSource } = require('typeorm');
  const getRepositoryToken = (entity: any) => `${entity.name}Repository`;
  return {
    TypeOrmModule: {
      forFeature: (entities: any[]) => ({
        module: class TypeOrmFeatureStub {},
        providers: entities.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: { manager: { query: jest.fn(), transaction: jest.fn() } },
        })),
        exports: entities.map((entity) => getRepositoryToken(entity)),
      }),
    },
    InjectRepository: (entity: any) => Inject(getRepositoryToken(entity)),
    InjectDataSource: () => Inject(TypeOrmDataSource),
    getDataSourceToken: () => TypeOrmDataSource,
    getRepositoryToken,
  };
});

const dataSource = {
  query: jest.fn(),
  transaction: jest.fn(),
};

@Global()
@Module({ providers: [{ provide: DataSource, useValue: dataSource }], exports: [DataSource] })
class DataSourceStubModule {}

describe('Grafo de dependencias de órdenes y pagos', () => {
  it('debe compilar OrdersModule con el DataSource simulado', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [DataSourceStubModule, OrdersModule] }).compile();

    await moduleRef.close();
  });

  it('debe compilar PaymentsModule con el DataSource simulado', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [DataSourceStubModule, PaymentsModule] }).compile();

    await moduleRef.close();
  });
});
