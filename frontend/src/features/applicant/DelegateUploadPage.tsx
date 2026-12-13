import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Checkbox,
  Chip,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { PublicCardSkeleton } from '../../shared/components/PageSkeleton';
import type { Document } from '../../shared/types/domain';
import { designTokens } from '../../theme';
import { getDelegatePortal, type DelegatePortalResponse } from './api';
import {
  getEmploymentLabel,
  getRequiredDocsForEmployment,
  LEY_21719_CONSENT_TEXT,
} from './chileanDocs';
import { DocumentChecklistCard } from './components/DocumentChecklistCard';

export function DelegateUploadPage() {
  const { delegateToken = '' } = useParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DelegatePortalResponse | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getDelegatePortal(delegateToken)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.consent_accepted_at) {
          setConsentAccepted(true);
        }
      })
      .catch(() => {
        if (!active) return;
        setError('Este enlace privado no es válido o ha expirado.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [delegateToken]);

  const handleDocumentUpdated = (updatedDoc: Document) => {
    setData((prev) => {
      if (!prev) return prev;
      const exists = prev.documents.some((d) => d.id === updatedDoc.id);
      const nextDocs = exists
        ? prev.documents.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
        : [...prev.documents, updatedDoc];
      return { ...prev, documents: nextDocs };
    });
  };

  if (loading) {
    return <PublicCardSkeleton rows={3} />;
  }

  if (error || !data) {
    return (
      <Alert severity="error" variant="outlined">
        {error ?? 'Enlace privado no encontrado.'}
      </Alert>
    );
  }

  const { participant, property, documents } = data;
  const roleLabel =
    participant.role === 'aval'
      ? 'Aval / Codeudor Solidario'
      : 'Co-postulante (Complemento de renta)';

  const requiredDocs =
    data.required_docs && data.required_docs.length > 0
      ? data.required_docs
      : getRequiredDocsForEmployment(participant.employment_type, property.rules?.required_docs);

  return (
    <Stack spacing={3}>
      <Card variant="outlined" sx={{ overflow: 'hidden' }}>
        <Box sx={{ bgcolor: designTokens.navy, color: '#FFFFFF', px: 2.5, py: 2 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
          >
            <Typography variant="h6" fontWeight={700} color="#FFFFFF">
              Carga privada de documentos
            </Typography>
            <Chip
              size="small"
              label={roleLabel}
              sx={{
                bgcolor: designTokens.emeraldSoft,
                color: designTokens.emeraldText,
                fontWeight: 600,
              }}
            />
          </Stack>
        </Box>
        <CardContent sx={{ p: 2.5 }}>
          <Stack spacing={0.5}>
            <Typography variant="body2" fontWeight={600} color="text.primary">
              Propiedad: {property.title} ({property.comuna})
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Participante: {participant.full_name} · {getEmploymentLabel(participant.employment_type)}
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Alert severity="info" icon={<LockOutlinedIcon />} variant="outlined">
        Tu enlace es privado. Solo el corredor verá tus documentos; el postulante principal
        únicamente verá tu avance, nunca tus archivos ni tus montos.
      </Alert>

      <Card variant="outlined">
        <CardContent>
          <FormControlLabel
            sx={{ alignItems: 'flex-start', m: 0 }}
            control={
              <Checkbox
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                sx={{ pt: 0, mr: 0.75 }}
              />
            }
            label={<Typography variant="body2">{LEY_21719_CONSENT_TEXT}</Typography>}
          />
        </CardContent>
      </Card>

      <Box>
        <DocumentChecklistCard
          tokenType="delegate"
          token={delegateToken}
          participantId={participant.id}
          requiredDocs={requiredDocs}
          documents={documents}
          disabled={!consentAccepted}
          onDocumentUpdated={handleDocumentUpdated}
        />
      </Box>
    </Stack>
  );
}
