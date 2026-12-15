import { Button } from '../../design/button';
import { ScreenState } from '../../design/screen-state';
import type { useCatalog } from './use-catalog';

interface CatalogEmptyProps {
  catalog: ReturnType<typeof useCatalog>;
  searching?: boolean;
  onClear?: () => void;
}

export function CatalogEmpty({ catalog, searching, onClear }: CatalogEmptyProps) {
  if (catalog.error && !catalog.index.length) {
    return (
      <ScreenState icon="cloud-offline-outline" title="Can’t load products" detail="Check your connection and try again.">
        <Button tone="secondary" label="Retry" onPress={() => void catalog.refetch()} busy={catalog.isFetching} />
      </ScreenState>
    );
  }

  if (!catalog.snapshot) {
    return <ScreenState busy title="Loading products…" />;
  }

  if (searching && onClear) {
    return (
      <ScreenState icon="search-outline" title="No matches" detail="Try another name, product code or barcode.">
        <Button tone="secondary" label="Show all products" onPress={onClear} />
      </ScreenState>
    );
  }

  return (
    <ScreenState icon="cube-outline" title="No products yet" detail="Add products in TezAccount on the web, then refresh.">
      <Button tone="secondary" label="Refresh products" onPress={() => void catalog.refetch()} busy={catalog.isFetching} />
    </ScreenState>
  );
}
