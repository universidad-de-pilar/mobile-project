import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import type { Option, OptionGroup } from '../domain/option-group.entity';
import {
  optionGroupInUse,
  optionNotInGroup,
  variantGroupAlreadyAssigned,
} from '../domain/option-group.errors';
import {
  IOptionGroupRepository,
  type OptionGroupData,
  type OptionGroupOptionData,
} from '../domain/option-group.repository';

const FOREIGN_KEY_VIOLATION = '23503';
const pgCode = (error: unknown): string | undefined => {
  const { driverError, code } = (error ?? {}) as {
    driverError?: { code?: string };
    code?: string;
  };
  return driverError?.code ?? code;
};

const GROUP_COLUMNS =
  'group_id, name, kind, selection_type, min_select, max_select, created_at, updated_at';

type OptionGroupRow = Omit<OptionGroup, 'options'>;
type OptionRow = Option & { group_id: string };
type PositionedOption = OptionGroupOptionData & { position: number };

const optionIdsOf = (options: OptionGroupOptionData[]): string[] =>
  options
    .map((option) => option.option_id)
    .filter((optionId): optionId is string => optionId !== undefined);

@Injectable()
export class PostgreOptionGroupRepository implements IOptionGroupRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(tenantId: string): Promise<OptionGroup[]> {
    const rows: OptionGroupRow[] = await this.dataSource.query(
      `SELECT ${GROUP_COLUMNS} FROM option_groups WHERE tenant_id = $1 ORDER BY name, group_id`,
      [tenantId],
    );
    return this.withOptions(tenantId, rows);
  }

  async findOne(
    tenantId: string,
    groupId: string,
  ): Promise<OptionGroup | null> {
    const rows: OptionGroupRow[] = await this.dataSource.query(
      `SELECT ${GROUP_COLUMNS} FROM option_groups WHERE tenant_id = $1 AND group_id = $2`,
      [tenantId, groupId],
    );
    const [group] = await this.withOptions(tenantId, rows);
    return group ?? null;
  }

  async create(tenantId: string, data: OptionGroupData): Promise<OptionGroup> {
    const groupId = await this.dataSource.transaction(async (manager) => {
      const rows: { group_id: string }[] = await manager.query(
        `INSERT INTO option_groups (tenant_id, name, kind, selection_type, min_select, max_select)
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING group_id`,
        [
          tenantId,
          data.name,
          data.kind,
          data.selection_type,
          data.min_select,
          data.max_select,
        ],
      );
      const id = rows[0].group_id;
      await this.replaceOptions(manager, tenantId, id, data.options);
      return id;
    });
    return (await this.findOne(tenantId, groupId))!;
  }

  async update(
    tenantId: string,
    groupId: string,
    data: OptionGroupData,
  ): Promise<OptionGroup | null> {
    const found = await this.dataSource.transaction(async (manager) => {
      // F3-D-6: el lock serializa dos PATCH concurrentes y protege la sincronizacion de opciones.
      const locked: { group_id: string; kind: string }[] = await manager.query(
        'SELECT group_id, kind FROM option_groups WHERE group_id = $1 AND tenant_id = $2 FOR UPDATE',
        [groupId, tenantId],
      );
      if (locked.length === 0) {
        return false;
      }

      // F5-N6: todo option_id enviado debe pertenecer a este grupo y tenant, bajo el mismo lock.
      const providedIds = optionIdsOf(data.options);
      await this.assertOptionsBelongToGroup(
        manager,
        tenantId,
        groupId,
        providedIds,
      );

      // F5-N7: pasar a variant solo si ningun producto asignado ya tiene otro grupo variant.
      if (data.kind === 'variant' && locked[0].kind !== 'variant') {
        await this.assertNoOtherVariant(manager, tenantId, groupId);
      }

      await manager.query(
        `UPDATE option_groups
                 SET name = $3, kind = $4, selection_type = $5, min_select = $6, max_select = $7, updated_at = now()
                 WHERE tenant_id = $1 AND group_id = $2`,
        [
          tenantId,
          groupId,
          data.name,
          data.kind,
          data.selection_type,
          data.min_select,
          data.max_select,
        ],
      );
      await this.syncOptions(manager, tenantId, groupId, data.options);
      return true;
    });
    if (!found) {
      return null;
    }
    return this.findOne(tenantId, groupId);
  }

  async delete(tenantId: string, groupId: string): Promise<boolean> {
    try {
      const [, affected]: [unknown, number] = await this.dataSource.query(
        'DELETE FROM option_groups WHERE tenant_id = $1 AND group_id = $2',
        [tenantId, groupId],
      );
      return affected > 0;
    } catch (error) {
      // ON DELETE RESTRICT de product_option_groups: el grupo esta en uso (F5-N1).
      throw pgCode(error) === FOREIGN_KEY_VIOLATION
        ? optionGroupInUse()
        : error;
    }
  }

  // Opciones de un lote de grupos, en el orden canonico del contrato (sort_order y option_id).
  private async withOptions(
    tenantId: string,
    rows: OptionGroupRow[],
  ): Promise<OptionGroup[]> {
    if (rows.length === 0) {
      return [];
    }
    const optionRows = await this.dataSource.query<OptionRow[]>(
      `SELECT group_id, option_id, name, price_delta, is_default, max_quantity, is_active, sort_order
             FROM options WHERE tenant_id = $1 AND group_id = ANY($2::uuid[])
             ORDER BY group_id, sort_order, option_id`,
      [tenantId, rows.map((row) => row.group_id)],
    );
    const optionsByGroup = new Map<string, Option[]>();
    for (const { group_id, ...option } of optionRows) {
      const options = optionsByGroup.get(group_id) ?? [];
      options.push(option);
      optionsByGroup.set(group_id, options);
    }
    return rows.map((row) => ({
      ...row,
      options: optionsByGroup.get(row.group_id) ?? [],
    }));
  }

  // Reemplazo atomico: el DELETE con CASCADE del grupo borra sus opciones antes de reinsertar.
  private async replaceOptions(
    manager: EntityManager,
    tenantId: string,
    groupId: string,
    options: OptionGroupOptionData[],
  ): Promise<void> {
    await manager.query(
      'DELETE FROM options WHERE group_id = $1 AND tenant_id = $2',
      [groupId, tenantId],
    );
    if (options.length === 0) {
      return;
    }
    await manager.query(
      `INSERT INTO options (group_id, tenant_id, name, price_delta, is_default, max_quantity, is_active, sort_order)
             SELECT $1, $2, o.name, o.price_delta::numeric, o.is_default, o.max_quantity, o.is_active, (o.position - 1)::int
             FROM unnest($3::text[], $4::text[], $5::boolean[], $6::smallint[], $7::boolean[])
                 WITH ORDINALITY AS o(name, price_delta, is_default, max_quantity, is_active, position)`,
      [
        groupId,
        tenantId,
        options.map((option) => option.name),
        options.map((option) => option.price_delta),
        options.map((option) => option.is_default),
        options.map((option) => option.max_quantity),
        options.map((option) => option.is_active),
      ],
    );
  }

  // F5-N6: los ids enviados tienen que existir en el grupo y el tenant; si no, 400 sin code.
  private async assertOptionsBelongToGroup(
    manager: EntityManager,
    tenantId: string,
    groupId: string,
    optionIds: string[],
  ): Promise<void> {
    if (optionIds.length === 0) {
      return;
    }
    const rows = await manager.query<{ option_id: string }[]>(
      'SELECT option_id FROM options WHERE group_id = $1 AND tenant_id = $2 AND option_id = ANY($3::uuid[])',
      [groupId, tenantId, optionIds],
    );
    const found = new Set(rows.map((row) => row.option_id));
    const unknown = optionIds.find((optionId) => !found.has(optionId));
    if (unknown !== undefined) {
      throw optionNotInGroup(unknown);
    }
  }

  // F5-N7: algun producto que tiene asignado este grupo ya tiene otro grupo variant.
  private async assertNoOtherVariant(
    manager: EntityManager,
    tenantId: string,
    groupId: string,
  ): Promise<void> {
    const rows: unknown[] = await manager.query(
      `SELECT 1
       FROM product_option_groups assigned
       JOIN product_option_groups other ON other.product_id = assigned.product_id AND other.tenant_id = assigned.tenant_id
       JOIN option_groups og ON og.group_id = other.group_id AND og.tenant_id = other.tenant_id
       WHERE assigned.tenant_id = $1 AND assigned.group_id = $2
         AND other.group_id <> $2 AND og.kind = 'variant'
       LIMIT 1`,
      [tenantId, groupId],
    );
    if (rows.length > 0) {
      throw variantGroupAlreadyAssigned();
    }
  }

  // F5-N6: conserva la identidad de las opciones: borra las ausentes, actualiza las que traen
  // option_id y crea las nuevas; el sort_order es la posicion en el body.
  private async syncOptions(
    manager: EntityManager,
    tenantId: string,
    groupId: string,
    options: OptionGroupOptionData[],
  ): Promise<void> {
    const providedIds = optionIdsOf(options);
    // order_items.option_id queda NULL por ON DELETE SET NULL; el snapshot del pedido no cambia.
    await manager.query(
      'DELETE FROM options WHERE group_id = $1 AND tenant_id = $2 AND NOT (option_id = ANY($3::uuid[]))',
      [groupId, tenantId, providedIds],
    );

    const positioned: PositionedOption[] = options.map((option, position) => ({
      ...option,
      position,
    }));
    const existing = positioned.filter(
      (option): option is PositionedOption & { option_id: string } =>
        option.option_id !== undefined,
    );
    if (existing.length > 0) {
      await manager.query(
        `UPDATE options o
         SET name = v.name, price_delta = v.price_delta::numeric, is_default = v.is_default,
             max_quantity = v.max_quantity, is_active = v.is_active, sort_order = v.sort_order, updated_at = now()
         FROM unnest($3::uuid[], $4::text[], $5::text[], $6::boolean[], $7::smallint[], $8::boolean[], $9::int[])
             AS v(option_id, name, price_delta, is_default, max_quantity, is_active, sort_order)
         WHERE o.option_id = v.option_id AND o.group_id = $1 AND o.tenant_id = $2`,
        [
          groupId,
          tenantId,
          existing.map((option) => option.option_id),
          existing.map((option) => option.name),
          existing.map((option) => option.price_delta),
          existing.map((option) => option.is_default),
          existing.map((option) => option.max_quantity),
          existing.map((option) => option.is_active),
          existing.map((option) => option.position),
        ],
      );
    }

    const fresh = positioned.filter((option) => option.option_id === undefined);
    if (fresh.length > 0) {
      await manager.query(
        `INSERT INTO options (group_id, tenant_id, name, price_delta, is_default, max_quantity, is_active, sort_order)
         SELECT $1, $2, o.name, o.price_delta::numeric, o.is_default, o.max_quantity, o.is_active, o.sort_order
         FROM unnest($3::text[], $4::text[], $5::boolean[], $6::smallint[], $7::boolean[], $8::int[])
             AS o(name, price_delta, is_default, max_quantity, is_active, sort_order)`,
        [
          groupId,
          tenantId,
          fresh.map((option) => option.name),
          fresh.map((option) => option.price_delta),
          fresh.map((option) => option.is_default),
          fresh.map((option) => option.max_quantity),
          fresh.map((option) => option.is_active),
          fresh.map((option) => option.position),
        ],
      );
    }
  }
}
