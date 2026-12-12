import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/select';
import { useProductBrands } from './product-brands.queries';

interface ProductBrandSelectProps {
  value: string;
  onChange: (id: string) => void;
}

export function ProductBrandSelect({ value, onChange }: ProductBrandSelectProps) {
  const { t } = useTranslation('masters');
  const { data, isError, refetch } = useProductBrands();
  const available = data?.brands.filter(item => item.active || item.id === value) ?? [];

  if (isError && !data) {
    return <button type="button" onClick={() => void refetch()}>{t('brands.retry')}</button>;
  }

  if (!available.length) {
    return null;
  }

  return (
    <Select
      searchable
      label={t('brands.brand')}
      value={value}
      options={[
        { value: '', label: t('brands.none') },
        ...available.map(b => ({ value: b.id, label: b.active ? b.name : t('brands.archived', { name: b.name }) })),
      ]}
      onChange={onChange}
    />
  );
}
