import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { GovernanceMemberDto, GovernanceRoleDto } from '../governance/governance.api';
import { useGovernanceMutations } from '../governance/governance.queries';
import { lockSnapshot } from './settings.api';
import { MemberControlsSection, MemberLockSection, type MemberLockMode } from './member-access-sections';
import { apiErrorMessage } from '../../app/api-error-message';

export interface MemberAccessDrawerProps {
  isOpen: boolean;
  editing: GovernanceMemberDto | null;
  roles: GovernanceRoleDto[];
  today: string;
  onClose: () => void;
}

interface AccessForm {
  name: string;
  email: string;
  initialPassword: string;
  roleId: string;
  lockMode: MemberLockMode;
  fixedLockDate: string;
  rollingDays: string;
  hideCost: boolean;
  lockPrice: boolean;
  lockDiscount: boolean;
  strictCredit: boolean;
  isActive: boolean;
}

function initialForm(editing: GovernanceMemberDto | null, roles: GovernanceRoleDto[], today: string): AccessForm {
  if (!editing) {
    const cashier = roles.find((r) => r.name.toLowerCase().includes('cashier'));

    return {
      name: '', email: '', initialPassword: '', roleId: cashier?.id ?? roles[0]?.id ?? '', lockMode: 'none',
      fixedLockDate: today, rollingDays: '7', hideCost: false, lockPrice: false, lockDiscount: false, strictCredit: false, isActive: true,
    };
  }

  return {
    name: editing.name,
    email: editing.email,
    initialPassword: '',
    roleId: editing.roleId,
    lockMode: editing.lockMode,
    fixedLockDate: editing.fixedLockDate ?? today,
    rollingDays: String(editing.lockMode === 'rolling_days' ? editing.rollingUnlockDays : 7),
    hideCost: editing.hideCostAndMargin,
    lockPrice: editing.fixedSaleRate,
    lockDiscount: editing.fixedDiscount,
    strictCredit: editing.restrictAboveCreditLimit,
    isActive: editing.status === 'active',
  };
}

export function MemberAccessDrawer({ isOpen, editing, roles, today, onClose }: MemberAccessDrawerProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [form, setForm] = useState(() => initialForm(editing, roles, today));
  const { name, email, initialPassword, roleId, lockMode, fixedLockDate, rollingDays, hideCost, lockPrice, lockDiscount, strictCredit, isActive } = form;
  const { addMember, updatePolicy } = useGovernanceMutations();
  const isBusy = addMember.isPending || updatePolicy.isPending;
  const idleSubmitLabel = editing ? t('member.saveAccess') : t('member.addMember');
  const submitLabel = isBusy ? t('common:states.saving') : idleSubmitLabel;

  function patch<K extends keyof AccessForm>(key: K) {
    return (value: AccessForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  }

  useEffect(() => {
    setForm(initialForm(editing, roles, today));
  }, [editing, roles, today, isOpen]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      const common = {
        roleId,
        lockMode,
        fixedLockDate: lockMode === 'fixed_date' ? fixedLockDate : null,
        rollingUnlockDays: lockMode === 'rolling_days' ? Number(rollingDays) : 0,
        hideCostAndMargin: hideCost,
        fixedSaleRate: lockPrice,
        fixedDiscount: lockDiscount,
        restrictAboveCreditLimit: strictCredit,
      };

      if (editing) {
        await updatePolicy.mutateAsync({
          userId: editing.userId,
          payload: { ...common, expectedLock: lockSnapshot(editing), status: isActive ? 'active' : 'inactive' },
        });
        toast.success(t('member.updated', { name: editing.name }));
      } else {
        const res = await addMember.mutateAsync({
          name,
          email,
          initialPassword: initialPassword.trim() || undefined,
          ...common,
        });
        const temp = res.member?.temporaryPassword;

        toast.success(temp ? t('member.addedTemp', { name, password: temp }) : t('member.added', { name }));
      }

      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <SheetDialog
      isOpen={isOpen}
      title={editing ? t('member.titleEdit', { name: editing.name }) : t('member.titleAdd')}
      subtitle={editing ? editing.email : t('member.subtitleAdd')}
      size="md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {!editing && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input id="mem-name" label={t('member.fullName')} value={name} onChange={(e) => patch('name')(e.target.value)} placeholder={t('member.fullNamePlaceholder')} required />
              <Input id="mem-email" type="email" label={t('member.email')} value={email} onChange={(e) => patch('email')(e.target.value)} placeholder="bilal@shop.pk" required />
            </div>
            <Input
              id="mem-password"
              type="password"
              label={t('member.password')}
              value={initialPassword}
              onChange={(e) => patch('initialPassword')(e.target.value)}
              placeholder={t('member.passwordPlaceholder')}
              minLength={8}
            />
          </div>
        )}

        <Select
          label={t('member.assignedRole')}
          value={roleId}
          options={roles.map((r) => ({ value: r.id, label: r.name, description: r.description ?? undefined }))}
          onChange={patch('roleId')}
        />

        <MemberLockSection
          lockMode={lockMode}
          fixedLockDate={fixedLockDate}
          rollingDays={rollingDays}
          onLockMode={patch('lockMode')}
          onFixedLockDate={patch('fixedLockDate')}
          onRollingDays={patch('rollingDays')}
        />

        <MemberControlsSection
          items={[
            { id: 'hideCost', checked: hideCost, set: patch('hideCost') },
            { id: 'lockPrice', checked: lockPrice, set: patch('lockPrice') },
            { id: 'lockDiscount', checked: lockDiscount, set: patch('lockDiscount') },
            { id: 'strictCredit', checked: strictCredit, set: patch('strictCredit') },
          ]}
          showActive={Boolean(editing)}
          isActive={isActive}
          onActive={patch('isActive')}
        />

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" disabled={isBusy}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
