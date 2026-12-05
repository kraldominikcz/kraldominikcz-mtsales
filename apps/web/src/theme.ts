import { createTheme, type MantineColorsTuple } from '@mantine/core';

/** Barvy z návrhu ikony mtSALES (dočasné, do dodání firemní identity – SPEC Q37). */
const brand: MantineColorsTuple = [
  '#e9eef7', '#cfd9ea', '#9fb2d4', '#6c89bd', '#4467aa', '#2e549e', '#214591', '#173878', '#0F2340', '#0a1830',
];
const accent: MantineColorsTuple = [
  '#fff1eb', '#ffdfd2', '#ffbea3', '#ff9a70', '#ff7c46', '#ff6b35', '#ff5f25', '#e44d16', '#cb430f', '#b13505',
];

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: 8,
  colors: { brand, accent },
  defaultRadius: 'md',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  headings: { fontWeight: '700' },
});
