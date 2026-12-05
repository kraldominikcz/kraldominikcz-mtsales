import { createTheme, type MantineColorsTuple } from '@mantine/core';

/** Firemní barvy manageTOGETHER (podklady/07-loga-a-brand): červená #E60000, šedá #C1C1C1. */
export const BRAND_RED = '#E60000';
export const BRAND_GREY = '#C1C1C1';

const brand: MantineColorsTuple = [
  '#ffe8e8', '#ffcfcf', '#ff9c9c', '#ff6464', '#ff3636', '#fa1515', '#e60000', '#c90000', '#b30000', '#990000',
];

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: 6,
  colors: { brand },
  defaultRadius: 'md',
  black: '#1f1f1f',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  headings: { fontWeight: '700' },
});
