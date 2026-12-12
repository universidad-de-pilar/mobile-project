import { StyleSheet, Text, View } from 'react-native';

import { AvailabilitySlotList } from '@/components/admin/availability-slots';
import { CollapsibleCard } from '@/components/admin/collapsible-card';
import { DateField } from '@/components/admin/date-field';
import { FieldGrid } from '@/components/admin/field-grid';
import { FormSection } from '@/components/admin/form-section';
import { IconButton } from '@/components/admin/icon-button';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Radius, Typography } from '@/components/ui/mostrador/tokens';
import { MAX_PRICES_PER_PRODUCT, MAX_PRICE_SLOTS, isExpiredPrice, isValidCalendarDate } from '@/lib/price-rules';
import type { PriceForm } from '@/lib/product-form-rules';
import { priceSummary } from '@/lib/price-summary';

type ProductPricesSectionProps = {
  prices: PriceForm[];
  /** Columnas de campos de `formLayout`; con una sola, el resumen va bajo el título. */
  columns: 1 | 2 | 3;
  sending: boolean;
  /** Fecha local del local (`YYYY-MM-DD`) para el aviso "Vencido". */
  today: string;
  priceError: string | null;
  amountErrorIndex: number;
  /** Precios del error mostrado: quedan desplegados. */
  forcedIndexes: number[];
  openIds: ReadonlySet<string>;
  onToggle: (priceId: string, forced: boolean) => void;
  onUpdate: (index: number, patch: Partial<PriceForm>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

/** Sección "Precios" del editor de producto: precios por fechas u horarios, plegables. */
export function ProductPricesSection({
  prices,
  columns,
  sending,
  today,
  priceError,
  amountErrorIndex,
  forcedIndexes,
  openIds,
  onToggle,
  onUpdate,
  onAdd,
  onRemove,
}: ProductPricesSectionProps) {
  return (
    <FormSection
      wide={false}
      title="Precios"
      description="Precios por fechas u horarios. Si ninguno aplica, se cobra el precio base."
    >
      {prices.length === 0 ? <Text style={styles.hint}>Solo se cobra el precio base.</Text> : null}
      {prices.map((p, index) => {
        const forced = forcedIndexes.includes(index);
        const expired =
          p.to !== null && isValidCalendarDate(p.to) && isExpiredPrice({ amount: '0.00', from: p.from, to: p.to, slots: [] }, today);
        const summary = priceSummary(p);
        return (
          <CollapsibleCard
            key={p.id}
            title={`Precio ${index + 1}`}
            summary={summary}
            summaryPlacement={columns === 1 ? 'below' : 'inline'}
            open={openIds.has(p.id)}
            forced={forced}
            onToggle={() => onToggle(p.id, forced)}
            accessibilityLabel={`Precio ${index + 1}: ${summary}${expired ? ', vencido' : ''}`}
            headerActions={
              <>
                {expired ? (
                  <View style={styles.expiredBadge}>
                    <Text style={styles.expiredText}>Vencido</Text>
                  </View>
                ) : null}
                <IconButton icon="close" label={`Quitar precio ${index + 1}`} disabled={sending} onPress={() => onRemove(index)} />
              </>
            }
          >
            <FieldGrid columns={columns}>
              <TextField
                label="Monto"
                value={p.amount}
                onChangeText={(amount) => onUpdate(index, { amount })}
                error={amountErrorIndex === index ? 'El monto debe ser mayor que 0.' : undefined}
                keyboardType="decimal-pad"
                editable={!sending}
                accessibilityLabel={`Monto del precio ${index + 1}`}
              />
              <DateField label="Desde (opcional)" value={p.from} onChange={(from) => onUpdate(index, { from })} disabled={sending} />
              <DateField label="Hasta (opcional)" value={p.to} onChange={(to) => onUpdate(index, { to })} disabled={sending} />
            </FieldGrid>
            <AvailabilitySlotList
              layout="chips"
              slots={p.slots}
              onChange={(next) => onUpdate(index, { slots: next })}
              disabled={sending}
              maxSlots={MAX_PRICE_SLOTS}
              emptyHint="Sin horarios, aplica todo el día."
            />
          </CollapsibleCard>
        );
      })}
      <Button
        title="Agregar precio"
        variant="secondary"
        size="compact"
        onPress={onAdd}
        disabled={sending || prices.length >= MAX_PRICES_PER_PRODUCT}
        accessibilityLabel="Agregar precio condicionado"
        style={styles.start}
      />
      {prices.length >= MAX_PRICES_PER_PRODUCT ? (
        <Text style={styles.hint}>{`Máximo ${MAX_PRICES_PER_PRODUCT} precios.`}</Text>
      ) : null}
      {priceError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {priceError}
        </Text>
      ) : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  start: { alignSelf: 'flex-start' },
  expiredBadge: { backgroundColor: Colors.dangerSoft, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  expiredText: { color: Colors.danger, fontFamily: Fonts.bold, fontSize: Typography.micro },
});
