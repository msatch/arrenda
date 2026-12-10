import { createTheme } from '@mui/material/styles';

/**
 * Neutral, token-ready Material UI theme for Arrendatario Express.
 *
 * Visual design, brand palette, typography scale, and component overrides
 * will be plugged in here once the UI/UX design system is finalized.
 */
export const theme = createTheme({
  // TODO(design): Plug in final brand palette & semantic verification colors
  // (e.g., primary, secondary, background, success/warning/error traffic lights).
  palette: {
    mode: 'light',
  },

  // TODO(design): Plug in final font family (e.g., Inter / Plus Jakarta Sans)
  // and tabular-nums defaults for CLP, UF, RUT, and ratio displays.
  typography: {
    fontFamily: [
      'system-ui',
      '-apple-system',
      'BlinkMacSystemFont',
      '"Segoe UI"',
      'Roboto',
      'sans-serif',
    ].join(','),
  },

  // TODO(design): Plug in border radius and spacing tokens.
  shape: {
    borderRadius: 8,
  },

  // TODO(design): Add MUI component style overrides & defaultProps here.
  components: {},
});
