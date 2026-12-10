import type { ReactNode } from 'react';
import { Box, Chip, Paper, Stack, Typography } from '@mui/material';

export interface PagePlaceholderProps {
  title: string;
  description: string;
  surfaceLabel: string;
  routeParam?: string;
  children?: ReactNode;
}

export function PagePlaceholder({
  title,
  description,
  surfaceLabel,
  routeParam,
  children,
}: PagePlaceholderProps) {
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Stack spacing={2}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Chip label={surfaceLabel} size="small" variant="outlined" />
          {routeParam ? <Chip label={routeParam} size="small" /> : null}
        </Box>

        <Typography variant="h5" component="h1">
          {title}
        </Typography>

        <Typography variant="body1" color="text.secondary">
          {description}
        </Typography>

        {children ? <Box sx={{ pt: 1 }}>{children}</Box> : null}
      </Stack>
    </Paper>
  );
}
