import { createTheme } from '@mui/material/styles';

/**
 * Arrendatario Express — FinTech / Legal-Tech Design System (Material UI)
 *
 * Inspired by Stripe / Fintoc / Linear:
 * - Crisp white (#FFFFFF) & soft slate (#F8FAFC) surfaces
 * - Deep trust navy (#0F172A) & slate (#475569) typography
 * - Confident emerald (#059669) primary accent
 * - Semantic traffic-light verification tokens (Pass / Amber / Red)
 * - 1px solid #E2E8F0 borders instead of heavy drop shadows
 * - Plus Jakarta Sans headings + Inter body + tabular-nums for financial figures
 */
export const designTokens = {
  navy: '#0F172A',
  navyLight: '#1E293B',
  slateText: '#334155',
  slateMuted: '#475569',
  border: '#E2E8F0',
  surfaceSubtle: '#F8FAFC',
  surfaceWhite: '#FFFFFF',
  emerald: '#059669',
  emeraldDark: '#047857',
  emeraldSoft: '#ECFDF5',
  amber: '#D97706',
  amberSoft: '#FFFBEB',
  amberText: '#92400E',
  red: '#DC2626',
  redSoft: '#FEF2F2',
  redText: '#991B1B',
  info: '#0284C7',
  infoSoft: '#F0F9FF',
  infoText: '#075985',
} as const;

const HEADING_FONT =
  '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const BODY_FONT =
  '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: designTokens.emerald,
      dark: designTokens.emeraldDark,
      light: '#10B981',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: designTokens.navy,
      dark: '#020617',
      light: designTokens.navyLight,
      contrastText: '#FFFFFF',
    },
    background: {
      default: designTokens.surfaceSubtle,
      paper: designTokens.surfaceWhite,
    },
    text: {
      primary: designTokens.navy,
      secondary: designTokens.slateMuted,
    },
    divider: designTokens.border,
    success: {
      main: designTokens.emerald,
      light: designTokens.emeraldSoft,
      dark: '#065F46',
      contrastText: '#FFFFFF',
    },
    warning: {
      main: designTokens.amber,
      light: designTokens.amberSoft,
      dark: designTokens.amberText,
      contrastText: '#FFFFFF',
    },
    error: {
      main: designTokens.red,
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
    h1: { fontFamily: HEADING_FONT, fontWeight: 700, letterSpacing: '-0.025em' },
    h2: { fontFamily: HEADING_FONT, fontWeight: 700, letterSpacing: '-0.025em' },
    h3: { fontFamily: HEADING_FONT, fontWeight: 700, letterSpacing: '-0.02em' },
    h4: { fontFamily: HEADING_FONT, fontWeight: 700, letterSpacing: '-0.02em' },
    h5: { fontFamily: HEADING_FONT, fontWeight: 700, letterSpacing: '-0.015em' },
    h6: { fontFamily: HEADING_FONT, fontWeight: 600, letterSpacing: '-0.01em' },
    subtitle1: { fontFamily: HEADING_FONT, fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  shape: {
    borderRadius: 10,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: designTokens.surfaceSubtle,
          color: designTokens.navy,
          WebkitFontSmoothing: 'antialiased',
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
          borderColor: designTokens.border,
          backgroundColor: designTokens.surfaceWhite,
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
          '&:focus-visible': {
            outline: `2px solid ${designTokens.emerald}`,
            outlineOffset: 2,
          },
        },
        outlined: {
          borderColor: designTokens.border,
          '&:hover': {
            borderColor: '#CBD5E1',
            backgroundColor: designTokens.surfaceSubtle,
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: 6,
        },
        colorSuccess: {
          backgroundColor: designTokens.emeraldSoft,
          color: '#065F46',
          borderColor: '#A7F3D0',
        },
        colorWarning: {
          backgroundColor: designTokens.amberSoft,
          color: designTokens.amberText,
          borderColor: '#FDE68A',
        },
        colorError: {
          backgroundColor: designTokens.redSoft,
          color: designTokens.redText,
          borderColor: '#FECACA',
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
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: designTokens.border,
          },
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: '#94A3B8',
          },
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          backgroundColor: designTokens.surfaceSubtle,
          '& .MuiTableCell-head': {
            color: designTokens.slateMuted,
            fontWeight: 600,
            borderBottomColor: designTokens.border,
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottomColor: designTokens.border,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          border: '1px solid',
        },
        standardSuccess: {
          backgroundColor: designTokens.emeraldSoft,
          color: '#065F46',
          borderColor: '#A7F3D0',
        },
        standardWarning: {
          backgroundColor: designTokens.amberSoft,
          color: designTokens.amberText,
          borderColor: '#FDE68A',
        },
        standardError: {
          backgroundColor: designTokens.redSoft,
          color: designTokens.redText,
          borderColor: '#FECACA',
        },
        standardInfo: {
          backgroundColor: designTokens.infoSoft,
          color: designTokens.infoText,
          borderColor: '#BAE6FD',
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          height: 2.5,
          borderRadius: 2,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          minHeight: 44,
        },
      },
    },
  },
});
