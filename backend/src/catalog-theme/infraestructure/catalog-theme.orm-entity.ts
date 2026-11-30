import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'catalog_themes' })
export class CatalogThemeOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'tenant_id' })
  tenant_id: string;

  @Column({ type: 'jsonb', nullable: true })
  draft: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  published: Record<string, unknown> | null;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updated_at: Date;
}
