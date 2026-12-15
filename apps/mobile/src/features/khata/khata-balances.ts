import { formatRupees, readMinor } from '../../design/money';
import type { CustomerPage } from '../customers/customer-register';

export function customerBalances(data: Pick<CustomerPage, 'customers' | 'summary'>, includeSettled = false) {
  const rows = data.customers
    .map(({ id, businessName, phone, openReceivable, openReceivableMinor }) => {
      const minor = readMinor(openReceivable, openReceivableMinor);
      const credit = minor < 0n;

      return { id, businessName, phone, credit, amount: credit ? -minor : minor };
    });
  const customers = includeSettled ? rows : rows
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

  const net = readMinor(data.summary.youWillGet, data.summary.youWillGetMinor);
  const direction = net < 0n ? 'You owe customers' : 'Customers owe you';

  return {
    customers,
    credit: net < 0n,
    label: net === 0n ? 'Net customer balance' : direction,
    amount: formatRupees(net < 0n ? -net : net),
    mixed: customers.some((customer) => customer.credit) && customers.some((customer) => !customer.credit && customer.amount > 0n),
  };
}
