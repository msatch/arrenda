import { Box, Grid2 as Grid, Paper, Skeleton, Stack } from '@mui/material';
import { designTokens } from '../../theme';

/**
 * Layout-matched skeleton placeholders for Operate & Read surfaces.
 * Prevents Cumulative Layout Shift (CLS) while API queries resolve.
 */
export function PropertyRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <Stack spacing={1.5} aria-busy="true" aria-label="Cargando lista">
      {Array.from({ length: count }).map((_, idx) => (
        <Paper key={idx} variant="outlined" sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
          >
            <Stack spacing={0.75} sx={{ width: '100%', maxWidth: 420 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Skeleton variant="text" width="62%" height={26} />
                <Skeleton variant="rounded" width={64} height={22} />
              </Stack>
              <Skeleton variant="text" width="80%" height={20} />
              <Skeleton variant="text" width="44%" height={18} />
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <Skeleton variant="rounded" width={116} height={34} />
              <Skeleton variant="rounded" width={128} height={34} />
              <Skeleton variant="rounded" width={132} height={34} />
            </Stack>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

export function SplitWorkspaceSkeleton() {
  return (
    <Stack spacing={3} aria-busy="true" aria-label="Cargando carpeta del postulante">
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        justifyContent="space-between"
      >
        <Box sx={{ width: '100%', maxWidth: 440 }}>
          <Skeleton variant="text" width={180} height={22} sx={{ mb: 0.5 }} />
          <Skeleton variant="text" width="85%" height={34} />
          <Skeleton variant="text" width="55%" height={20} />
        </Box>
        <Stack direction="row" spacing={1}>
          <Skeleton variant="rounded" width={160} height={36} />
          <Skeleton variant="rounded" width={140} height={36} />
          <Skeleton variant="rounded" width={190} height={36} />
        </Stack>
      </Stack>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Paper variant="outlined" sx={{ p: 2.5 }}>
            <Stack spacing={1.5}>
              <Skeleton variant="text" width={170} height={24} />
              <Skeleton variant="rounded" height={46} />
              <Skeleton variant="rounded" height={46} />
              <Skeleton variant="rounded" height={46} />
              <Skeleton variant="rounded" height={240} sx={{ mt: 1 }} />
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={2.5}>
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Skeleton variant="text" width={210} height={24} sx={{ mb: 1 }} />
              <Stack direction="row" spacing={4}>
                <Skeleton variant="rounded" width={130} height={44} />
                <Skeleton variant="rounded" width={110} height={44} />
                <Skeleton variant="rounded" width={140} height={44} />
              </Stack>
            </Paper>
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Stack spacing={1.5}>
                <Skeleton variant="text" width={240} height={24} />
                <Skeleton variant="rounded" height={76} />
                <Skeleton variant="rounded" height={76} />
              </Stack>
            </Paper>
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}

export function PlansGridSkeleton() {
  return (
    <Stack spacing={3} aria-busy="true" aria-label="Cargando planes y créditos">
      <Box sx={{ maxWidth: 480 }}>
        <Skeleton variant="text" width="65%" height={34} />
        <Skeleton variant="text" width="90%" height={20} />
      </Box>
      <Skeleton variant="rounded" height={88} />
      <Grid container spacing={2.5}>
        {Array.from({ length: 4 }).map((_, idx) => (
          <Grid key={idx} size={{ xs: 12, sm: 6, lg: 3 }}>
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Stack spacing={1.5}>
                <Skeleton variant="text" width="60%" height={24} />
                <Skeleton variant="text" width="50%" height={36} />
                <Skeleton variant="text" width="95%" height={20} />
                <Skeleton variant="text" width="80%" height={20} />
                <Skeleton variant="rounded" height={38} sx={{ mt: 2 }} />
              </Stack>
            </Paper>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}

export function PublicCardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Stack spacing={2.5} aria-busy="true">
      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Box sx={{ bgcolor: designTokens.navy, px: 2.5, py: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Skeleton
              variant="circular"
              width={40}
              height={40}
              sx={{ bgcolor: 'rgba(255,255,255,0.16)' }}
            />
            <Box sx={{ flex: 1 }}>
              <Skeleton
                variant="text"
                width="48%"
                height={22}
                sx={{ bgcolor: 'rgba(255,255,255,0.18)' }}
              />
              <Skeleton
                variant="text"
                width="32%"
                height={18}
                sx={{ bgcolor: 'rgba(255,255,255,0.12)' }}
              />
            </Box>
          </Stack>
        </Box>
        <Box sx={{ p: 2.5 }}>
          <Stack spacing={1.5}>
            <Skeleton variant="text" width="65%" height={28} />
            <Stack direction="row" spacing={1}>
              <Skeleton variant="rounded" width={130} height={24} />
              <Skeleton variant="rounded" width={150} height={24} />
            </Stack>
          </Stack>
        </Box>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          <Skeleton variant="text" width="52%" height={28} />
          {Array.from({ length: rows }).map((_, idx) => (
            <Skeleton key={idx} variant="rounded" height={42} />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
