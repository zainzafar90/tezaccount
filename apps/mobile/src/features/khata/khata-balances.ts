import { toMinor } from '@tezaccount/shared';
import { formatRupees } from '../../design/money';
import type { KhataOverview } from './khata.api';

export function customerBalances(data: KhataOverview) {
  const customers = data.customers
    .map(({ id, businessName, phone, openReceivable }) => {
      const minor = toMinor(openReceivable);
      const credit = minor < 0n;

      return { id, businessName, phone, credit, amount: credit ? -minor : minor };
    })
    .filter((customer) => customer.amount > 0n)
    .sort((a, b) => {
      if (a.credit !== b.credit) {
        return a.credit ? 1 : -1;
      }

      if (a.amount === b.amount) {
        return 0;
      }

      return a.amount > b.amount ? -1 : 1;
    });

  const net = toMinor(data.summary.youWillGet);
  const direction = net < 0n ? 'You owe customers' : 'Customers owe you';

  return {
    customers,
    credit: net < 0n,
    label: net === 0n ? 'Net customer balance' : direction,
    amount: formatRupees(net < 0n ? -net : net),
    mixed: customers.some((customer) => customer.credit) && customers.some((customer) => !customer.credit),
  };
}
