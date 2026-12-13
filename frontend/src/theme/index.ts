import { alpha, createTheme } from '@mui/material/styles';

/**
 * Umbral Visual System (Material UI)
 *
 * Tokens sourced from src/assets/brand/umbral.css:
 * - Noche (#182346): primary text and navigation surfaces
 * - Azul (#304CB2 / hover #233678): interactive actions, buttons, links, and focus rings
 * - Luz (#FFC565): reserved for the inverse brand mark and cover accents on Noche
 * - Lino (#F8F6F0): general page canvas
 * - Blanco (#FFFFFF): Fichas, cards, and form surfaces
 * - Divisor (#DDE0E7): 1px structural borders and dividers
 * - Depth: 1px border, 8px radius everywhere; shadow reserved for menus and dialogs
 */
export const designTokens = {
  // Core Umbral palette
  ink: '#182346',
  navy: '#182346',
  navyLight: '#23315C',
  navyBorder: 'rgba(255, 255, 255, 0.12)',
  onNavyMuted: 'rgba(255, 255, 255, 0.78)',
  onNavySubtle: 'rgba(255, 255, 255, 0.14)',

  primary: '#304CB2',
  primaryHover: '#233678',
  primarySoft: '#EEF2FF',
  primaryBorder: '#C7D2FE',
  onPrimary: '#FFFFFF',
  lightOnNavy: '#FFC565',

  slateText: '#33415C',
  slateMuted: '#505C73',
  border: '#DDE0E7',
  borderStrong: '#BFC5D2',
  canvas: '#F8F6F0',
  surfaceSubtle: '#F8F6F0',
  surfaceMuted: '#EFECE3',
  surfaceWhite: '#FFFFFF',

  // Semantic verification states (Coincide / Por revisar / Diferencia)
  match: '#065F46',
  emerald: '#065F46',
  emeraldDark: '#064E3B',
  emeraldText: '#065F46',
  emeraldSoft: '#ECFDF5',
  emeraldBorder: '#A7F3D0',

  review: '#92400E',
  amber: '#92400E',
  amberSoft: '#FFFBEB',
  amberText: '#92400E',
  amberBorder: '#FDE68A',

  difference: '#991B1B',
  red: '#991B1B',
  redSoft: '#FEF2F2',
  redText: '#991B1B',
  redBorder: '#FECACA',

  info: '#304CB2',
  infoSoft: '#EEF2FF',
  infoText: '#233678',
  infoBorder: '#C7D2FE',

  radiusSm: '6px',
  radiusMd: '8px',
  radiusLg: '8px',
  overlayShadow: '0 8px 24px rgb(24 35 70 / 12%)',
} as const;

const HEADING_FONT =
  '"Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const BODY_FONT =
  '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const FOCUS_RING = {
  outline: `2px solid ${designTokens.primary}`,
  outlineOffset: '2px',
};

const EASE_OUT_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: designTokens.primary,
      dark: designTokens.primaryHover,
      light: '#4C68CE',
      contrastText: designTokens.onPrimary,
    },
    secondary: {
      main: designTokens.navy,
      dark: '#101833',
      light: designTokens.navyLight,
      contrastText: '#FFFFFF',
    },
    background: {
      default: designTokens.canvas,
      paper: designTokens.surfaceWhite,
    },
    text: {
      primary: designTokens.ink,
      secondary: designTokens.slateMuted,
    },
    divider: designTokens.border,
    success: {
      main: designTokens.match,
      light: designTokens.emeraldSoft,
      dark: designTokens.emeraldDark,
      contrastText: '#FFFFFF',
    },
    warning: {
      main: designTokens.review,
      light: designTokens.amberSoft,
      dark: designTokens.amberText,
      contrastText: '#FFFFFF',
    },
    error: {
      main: designTokens.difference,
      light: designTokens.redSoft,
      dark: designTokens.redText,
      contrastText: '#FFFFFF',
    },
    info: {
      main: designTokens.info,
      light: designTokens.infoSoft,
      dark: designTokens.infoText,
      contrastText: '#FFFFFF',
    },
  },
  typography: {
    fontFamily: BODY_FONT,
    h1: {
      fontFamily: HEADING_FONT,
      fontSize: '2rem',
      lineHeight: 1.2,
      fontWeight: 700,
      letterSpacing: '-0.025em',
    },
    h2: {
      fontFamily: HEADING_FONT,
      fontSize: '1.75rem',
      lineHeight: 1.25,
      fontWeight: 700,
      letterSpacing: '-0.025em',
    },
    h3: {
      fontFamily: HEADING_FONT,
      fontSize: '1.5rem',
      lineHeight: 1.28,
      fontWeight: 700,
      letterSpacing: '-0.02em',
    },
    h4: {
      fontFamily: HEADING_FONT,
      fontSize: '1.375rem',
      lineHeight: 1.3,
      fontWeight: 700,
      letterSpacing: '-0.02em',
    },
    h5: {
      fontFamily: HEADING_FONT,
      fontSize: '1.25rem',
      lineHeight: 1.32,
      fontWeight: 700,
      letterSpacing: '-0.015em',
    },
    h6: {
      fontFamily: HEADING_FONT,
      fontSize: '1.0625rem',
      lineHeight: 1.35,
      fontWeight: 700,
      letterSpacing: '-0.01em',
    },
    subtitle1: {
      fontFamily: HEADING_FONT,
      fontSize: '0.96875rem',
      lineHeight: 1.45,
      fontWeight: 600,
      letterSpacing: '-0.005em',
    },
    subtitle2: {
      fontSize: '0.875rem',
      lineHeight: 1.45,
      fontWeight: 600,
    },
    body1: {
      fontSize: '0.9375rem',
      lineHeight: 1.55,
    },
    body2: {
      fontSize: '0.875rem',
      lineHeight: 1.55,
    },
    caption: {
      fontSize: '0.78125rem',
      lineHeight: 1.45,
    },
    button: {
      textTransform: 'none',
      fontWeight: 600,
      letterSpacing: '-0.005em',
    },
  },
  shape: {
    borderRadius: 8,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          colorScheme: 'light',
          scrollBehavior: 'smooth',
        },
        body: {
          backgroundColor: designTokens.canvas,
          color: designTokens.ink,
          WebkitFontSmoothing: 'antialiased',
          MozOsxFontSmoothing: 'grayscale',
          textRendering: 'optimizeLegibility',
          accentColor: designTokens.primary,
          scrollbarColor: `${designTokens.borderStrong} transparent`,
        },
        '::selection': {
          backgroundColor: alpha(designTokens.primary, 0.16),
          color: designTokens.ink,
        },
        'h1, h2, h3, h4, h5, h6': {
          textWrap: 'balance',
        },
        'input, textarea': {
          caretColor: designTokens.primary,
        },
        'input[type="number"]': {
          fontVariantNumeric: 'tabular-nums',
        },
        'a[href], button:not(:disabled), [role="button"]:not([aria-disabled="true"]), select:not(:disabled), summary': {
          cursor: 'pointer',
        },
        'button:disabled, [aria-disabled="true"]': {
          cursor: 'not-allowed',
        },
        a: {
          textUnderlineOffset: '3px',
          textDecorationThickness: '1px',
        },
        '.tabular-nums': {
          fontVariantNumeric: 'tabular-nums',
        },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
            transitionDuration: '0.01ms !important',
            scrollBehavior: 'auto !important',
          },
        },
      },
    },
    MuiAppBar: {
      defaultProps: {
        elevation: 0,
      },
      styleOverrides: {
        root: {
          borderBottom: `1px solid ${designTokens.border}`,
        },
      },
    },
    MuiPaper: {
      defaultProps: {
        elevation: 0,
      },
      styleOverrides: {
        rounded: {
          borderRadius: 8,
        },
        outlined: {
          borderColor: designTokens.border,
          backgroundColor: designTokens.surfaceWhite,
        },
      },
    },
    MuiCard: {
      defaultProps: {
        variant: 'outlined',
      },
      styleOverrides: {
        root: {
          borderRadius: 8,
          borderColor: designTokens.border,
          backgroundColor: designTokens.surfaceWhite,
          boxShadow: 'none',
        },
      },
    },
    MuiCardContent: {
      styleOverrides: {
        root: {
          padding: 20,
          '&:last-child': {
            paddingBottom: 20,
          },
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          borderRadius: 8,
          border: `1px solid ${designTokens.border}`,
          boxShadow: designTokens.overlayShadow,
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          borderRadius: 8,
          border: `1px solid ${designTokens.border}`,
          boxShadow: designTokens.overlayShadow,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 8,
          border: `1px solid ${designTokens.border}`,
          boxShadow: designTokens.overlayShadow,
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontFamily: HEADING_FONT,
          fontWeight: 700,
          fontSize: '1.0625rem',
          padding: '18px 24px 12px',
        },
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: {
          padding: '12px 24px 20px',
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: '12px 24px 18px',
          gap: 4,
        },
      },
    },
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontWeight: 600,
          minHeight: 36,
          transition: `background-color 160ms ${EASE_OUT_EXPO}, border-color 160ms ${EASE_OUT_EXPO}, color 160ms ${EASE_OUT_EXPO}, transform 120ms ${EASE_OUT_EXPO}`,
          '&:active:not(:disabled)': {
            transform: 'translateY(0.5px)',
          },
          '&:focus-visible': FOCUS_RING,
        },
        sizeSmall: {
          minHeight: 34,
          paddingInline: 12,
        },
        sizeLarge: {
          minHeight: 44,
          paddingInline: 20,
        },
        containedPrimary: {
          backgroundColor: designTokens.primary,
          color: designTokens.onPrimary,
          '&:hover': {
            backgroundColor: designTokens.primaryHover,
          },
        },
        outlined: {
          borderColor: designTokens.border,
          color: designTokens.ink,
          backgroundColor: designTokens.surfaceWhite,
          '&:hover': {
            borderColor: designTokens.borderStrong,
            backgroundColor: designTokens.canvas,
          },
        },
        outlinedError: {
          borderColor: designTokens.redBorder,
          color: designTokens.redText,
          '&:hover': {
            borderColor: designTokens.red,
            backgroundColor: designTokens.redSoft,
          },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          '&:focus-visible': FOCUS_RING,
        },
      },
    },
    MuiLink: {
      styleOverrides: {
        root: {
          color: designTokens.primary,
          fontWeight: 600,
          textUnderlineOffset: '3px',
          '&:hover': {
            color: designTokens.primaryHover,
          },
          '&:focus-visible': {
            ...FOCUS_RING,
            borderRadius: 4,
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: 6,
          border: '1px solid transparent',
        },
        outlined: {
          borderColor: designTokens.border,
        },
        colorSuccess: {
          backgroundColor: designTokens.emeraldSoft,
          color: designTokens.emeraldText,
          borderColor: designTokens.emeraldBorder,
          '& .MuiChip-icon': {
            color: designTokens.match,
          },
        },
        colorWarning: {
          backgroundColor: designTokens.amberSoft,
          color: designTokens.amberText,
          borderColor: designTokens.amberBorder,
          '& .MuiChip-icon': {
            color: designTokens.review,
          },
        },
        colorError: {
          backgroundColor: designTokens.redSoft,
          color: designTokens.redText,
          borderColor: designTokens.redBorder,
          '& .MuiChip-icon': {
            color: designTokens.difference,
          },
        },
        colorInfo: {
          backgroundColor: designTokens.infoSoft,
          color: designTokens.infoText,
          borderColor: designTokens.infoBorder,
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        size: 'small',
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: designTokens.surfaceWhite,
          borderRadius: 8,
          transition: `box-shadow 160ms ${EASE_OUT_EXPO}, border-color 160ms ${EASE_OUT_EXPO}`,
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: designTokens.border,
          },
          '&:hover:not(.Mui-disabled) .MuiOutlinedInput-notchedOutline': {
            borderColor: designTokens.borderStrong,
          },
          '&.Mui-focused': {
            boxShadow: `0 0 0 3px ${alpha(designTokens.primary, 0.14)}`,
          },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: designTokens.primary,
            borderWidth: 1.5,
          },
        },
      },
    },
    MuiFormHelperText: {
      styleOverrides: {
        root: {
          marginLeft: 2,
          marginTop: 4,
          fontVariantNumeric: 'tabular-nums',
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: {
          backgroundColor: designTokens.canvas,
          borderRadius: 8,
        },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 8,
          borderColor: designTokens.border,
          color: designTokens.slateMuted,
          paddingInline: 14,
          minHeight: 36,
          '&:focus-visible': FOCUS_RING,
          '&.Mui-selected': {
            backgroundColor: designTokens.navy,
            color: '#FFFFFF',
            borderColor: designTokens.navy,
            '&:hover': {
              backgroundColor: designTokens.navyLight,
            },
          },
        },
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          '&.Mui-focusVisible': FOCUS_RING,
        },
      },
    },
    MuiRadio: {
      styleOverrides: {
        root: {
          '&.Mui-focusVisible': FOCUS_RING,
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        switchBase: {
          '&.Mui-focusVisible': FOCUS_RING,
        },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          transition: `background-color 150ms ${EASE_OUT_EXPO}`,
          '&:focus-visible': FOCUS_RING,
          '&.Mui-selected': {
            backgroundColor: designTokens.primarySoft,
            color: designTokens.primaryHover,
            '&:hover': {
              backgroundColor: alpha(designTokens.primary, 0.14),
            },
          },
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          backgroundColor: designTokens.canvas,
          '& .MuiTableCell-head': {
            color: designTokens.slateMuted,
            fontWeight: 600,
            fontSize: '0.8125rem',
            borderBottomColor: designTokens.border,
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottomColor: designTokens.border,
          paddingBlock: 11,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          border: '1px solid',
          alignItems: 'flex-start',
        },
        standardSuccess: {
          backgroundColor: designTokens.emeraldSoft,
          color: designTokens.emeraldText,
          borderColor: designTokens.emeraldBorder,
          '& .MuiAlert-icon': { color: designTokens.match },
        },
        outlinedSuccess: {
          backgroundColor: designTokens.emeraldSoft,
          color: designTokens.emeraldText,
          borderColor: designTokens.emeraldBorder,
          '& .MuiAlert-icon': { color: designTokens.match },
        },
        standardWarning: {
          backgroundColor: designTokens.amberSoft,
          color: designTokens.amberText,
          borderColor: designTokens.amberBorder,
          '& .MuiAlert-icon': { color: designTokens.review },
        },
        outlinedWarning: {
          backgroundColor: designTokens.amberSoft,
          color: designTokens.amberText,
          borderColor: designTokens.amberBorder,
          '& .MuiAlert-icon': { color: designTokens.review },
        },
        standardError: {
          backgroundColor: designTokens.redSoft,
          color: designTokens.redText,
          borderColor: designTokens.redBorder,
          '& .MuiAlert-icon': { color: designTokens.difference },
        },
        outlinedError: {
          backgroundColor: designTokens.redSoft,
          color: designTokens.redText,
          borderColor: designTokens.redBorder,
          '& .MuiAlert-icon': { color: designTokens.difference },
        },
        standardInfo: {
          backgroundColor: designTokens.infoSoft,
          color: designTokens.infoText,
          borderColor: designTokens.infoBorder,
          '& .MuiAlert-icon': { color: designTokens.info },
        },
        outlinedInfo: {
          backgroundColor: designTokens.infoSoft,
          color: designTokens.infoText,
          borderColor: designTokens.infoBorder,
          '& .MuiAlert-icon': { color: designTokens.info },
        },
      },
    },
    MuiTabs: {
      defaultProps: {
        allowScrollButtonsMobile: true,
      },
      styleOverrides: {
        indicator: {
          height: 2.5,
          borderRadius: 2,
        },
        scrollButtons: {
          color: designTokens.slateMuted,
          '&.Mui-disabled': {
            opacity: 0.25,
          },
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          minHeight: 44,
          paddingInline: 14,
          borderRadius: '8px 8px 0 0',
          '&:focus-visible': FOCUS_RING,
        },
      },
    },
    MuiSkeleton: {
      defaultProps: {
        animation: 'wave',
      },
      styleOverrides: {
        root: {
          backgroundColor: designTokens.surfaceMuted,
        },
        rounded: {
          borderRadius: 8,
        },
      },
    },
    MuiSnackbarContent: {
      styleOverrides: {
        root: {
          backgroundColor: designTokens.navy,
          color: '#FFFFFF',
          borderRadius: 8,
          fontWeight: 500,
          boxShadow: designTokens.overlayShadow,
        },
      },
    },
  },
});
