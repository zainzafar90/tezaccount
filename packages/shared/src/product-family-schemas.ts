import { z } from 'zod';
import { WARRANTY_CAP_POLICIES } from './enums.js';
import { MAX_FAMILY_COMBINATIONS, MAX_FAMILY_OPTIONS, MAX_FAMILY_VALUES_PER_OPTION } from './product-family.js';
import { decimalMoneySchema, minorStringSchema } from './schemas.js';

export const productFamilyOptionSchema = z.object({
  name: z.string().trim().min(1).max(60),
  values: z.array(z.string().trim().min(1).max(60)).min(1).max(MAX_FAMILY_VALUES_PER_OPTION),
});

export const optionValuesRecordSchema = z.record(
  z.string().trim().min(1).max(60),
  z.string().trim().min(1).max(60)
);

export const familyProductDefaultsSchema = z.object({
  productType: z.enum(['stock', 'service', 'assembly']).default('stock'),
  categoryId: z.string().uuid().nullable().optional(),
  brandId: z.string().uuid().nullable().optional(),
  defaultBusinessUnitId: z.string().uuid().optional(),
  baseUomId: z.string().uuid().optional(),
  preferredSupplierId: z.string().uuid().nullable().optional(),
  lowStockThreshold: z.number().int().min(0).default(0),
  trackLots: z.boolean().default(true),
  trackSerials: z.boolean().default(false),
  trackShelfExpiry: z.boolean().default(false),
  defaultShelfLifeDays: z.number().int().min(0).max(3650).nullable().optional(),
  defaultSupplierWarrantyDays: z.number().int().min(0).max(3650).nullable().optional(),
  defaultCustomerWarrantyDays: z.number().int().min(0).max(3650).nullable().optional(),
  warrantyCapPolicy: z.enum(WARRANTY_CAP_POLICIES).default('capped_by_supplier'),
  supplierWarrantyBufferDays: z.number().int().min(0).max(365).default(0),
  hsCode: z.string().trim().max(32).optional(),
});

export const familyGenerateItemSchema = z.object({
  code: z.string().trim().min(2).max(64),
  sku: z.string().trim().max(80).optional(),
  barcode: z.string().trim().max(120).optional(),
  name: z.string().trim().min(2).max(255),
  optionValues: optionValuesRecordSchema,
  salePriceMajor: decimalMoneySchema.optional(),
  salePriceMinor: minorStringSchema.optional(),
  purchaseCostMajor: decimalMoneySchema.optional(),
  purchaseCostMinor: minorStringSchema.optional(),
});

export const generateProductFamilySchema = z.object({
  name: z.string().trim().min(2).max(160),
  options: z.array(productFamilyOptionSchema).min(1).max(MAX_FAMILY_OPTIONS),
  defaults: familyProductDefaultsSchema,
  items: z.array(familyGenerateItemSchema).min(1).max(MAX_FAMILY_COMBINATIONS),
});

export const groupProductMemberSchema = z.object({
  productId: z.string().uuid(),
  optionValues: optionValuesRecordSchema,
});

export const groupProductFamilySchema = z.object({
  name: z.string().trim().min(2).max(160),
  options: z.array(productFamilyOptionSchema).min(1).max(MAX_FAMILY_OPTIONS),
  members: z.array(groupProductMemberSchema).min(1).max(MAX_FAMILY_COMBINATIONS),
});

export const productFamilyActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('rename_family'), name: z.string().trim().min(2).max(160) }),
  z.object({ action: z.literal('rename_option'), fromName: z.string().trim().min(1).max(60), toName: z.string().trim().min(1).max(60) }),
  z.object({
    action: z.literal('rename_value'),
    optionName: z.string().trim().min(1).max(60),
    fromValue: z.string().trim().min(1).max(60),
    toValue: z.string().trim().min(1).max(60),
  }),
  z.object({
    action: z.literal('add_option'),
    optionName: z.string().trim().min(1).max(60),
    values: z.array(z.string().trim().min(1).max(60)).min(1).max(MAX_FAMILY_VALUES_PER_OPTION),
    defaultValue: z.string().trim().min(1).max(60),
  }),
  z.object({ action: z.literal('remove_option'), optionName: z.string().trim().min(1).max(60) }),
  z.object({
    action: z.literal('add_values'),
    optionName: z.string().trim().min(1).max(60),
    values: z.array(z.string().trim().min(1).max(60)).min(1).max(MAX_FAMILY_VALUES_PER_OPTION),
  }),
  z.object({
    action: z.literal('add_members'),
    defaults: familyProductDefaultsSchema.optional(),
    items: z.array(familyGenerateItemSchema).min(1).max(MAX_FAMILY_COMBINATIONS),
  }),
  z.object({
    action: z.literal('attach_products'),
    members: z.array(groupProductMemberSchema).min(1).max(MAX_FAMILY_COMBINATIONS),
  }),
  z.object({ action: z.literal('detach_member'), productId: z.string().uuid() }),
  z.object({
    action: z.literal('bulk_price'),
    productIds: z.array(z.string().uuid()).min(1).max(MAX_FAMILY_COMBINATIONS).optional(),
    salePriceMajor: decimalMoneySchema.optional(),
    salePriceMinor: minorStringSchema.optional(),
    purchaseCostMajor: decimalMoneySchema.optional(),
    purchaseCostMinor: minorStringSchema.optional(),
  }),
  z.object({ action: z.literal('ungroup') }),
]);

export type FamilyProductDefaultsInput = z.infer<typeof familyProductDefaultsSchema>;
export type FamilyGenerateItemInput = z.infer<typeof familyGenerateItemSchema>;
export type GenerateProductFamilyInput = z.infer<typeof generateProductFamilySchema>;
export type GroupProductFamilyInput = z.infer<typeof groupProductFamilySchema>;
export type ProductFamilyActionInput = z.infer<typeof productFamilyActionSchema>;
