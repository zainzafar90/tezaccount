export const queryKeys = {
  session: ['session'] as const,
  catalog: (organizationId: string) => ['catalog', organizationId] as const,
  khata: (organizationId: string) => ['khata', organizationId] as const,
};
