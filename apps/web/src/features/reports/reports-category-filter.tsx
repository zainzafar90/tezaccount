import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { useReportLabels } from './report-labels';

export interface ReportsCategoryFilterProps {
  categories: string[];
  selected: string;
  onSelect: (category: string) => void;
}

export function ReportsCategoryFilter({ categories, selected, onSelect }: ReportsCategoryFilterProps) {
  const { t } = useTranslation('common');
  const labels = useReportLabels();

  return (
    <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {categories.map((category) => (
        <Button
          key={category}
          size="xs"
          aria-pressed={selected === category}
          variant={selected === category ? 'dark' : 'outline'}
          onClick={() => onSelect(category)}
        >
          {category === 'all' ? t('choices.all') : labels.categoryLabel(category)}
        </Button>
      ))}
    </div>
  );
}
