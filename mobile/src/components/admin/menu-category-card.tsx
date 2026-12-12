import { Ionicons } from '@expo/vector-icons';

import { RowCard, RowPosition, RowText } from '@/components/admin/row-card';
import { Colors } from '@/components/ui/mostrador/tokens';

type MenuCategoryCardProps = {
  position: number;
  name: string;
  count: number;
  selected: boolean;
  /** En el celular la tarjeta abre el detalle: muestra la flecha. */
  chevron: boolean;
  onPress: () => void;
};

/** Tarjeta de una categoría en el maestro del editor de menú: posición, nombre y cantidad de productos. */
export function MenuCategoryCard({ position, name, count, selected, chevron, onPress }: MenuCategoryCardProps) {
  const noun = count === 1 ? 'producto' : 'productos';
  return (
    <RowCard
      tone="subtle"
      accent={selected ? 'strong' : 'none'}
      selected={selected}
      onPress={onPress}
      accessibilityLabel={`${name}, ${count} ${noun}`}
      leading={<RowPosition n={position} />}
      trailing={chevron ? <Ionicons name="chevron-forward" size={16} color={Colors.muted} /> : null}
    >
      <RowText title={name} subtitle={`${count} ${noun}`} strong />
    </RowCard>
  );
}
