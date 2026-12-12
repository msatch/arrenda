import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import type { Document } from '../../shared/types/domain';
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
    return (
      <Stack alignItems="center" py={6} spacing={2}>
        <CircularProgress />
        <Typography variant="body2" color="text.secondary">
          Cargando enlace privado...
        </Typography>
      </Stack>
    );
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
      <Card variant="outlined" sx={{ borderColor: '#E2E8F0', borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ bgcolor: '#0F172A', color: '#FFFFFF', px: 2.5, py: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Typography variant="h6" fontWeight={700} color="#FFFFFF">
              Carga privada de documentos
            </Typography>
            <Chip
              size="small"
              label={roleLabel}
              sx={{ bgcolor: '#ECFDF5', color: '#047857', fontWeight: 600 }}
            />
          </Stack>
        </Box>
        <CardContent sx={{ p: 2.5 }}>
          <Stack spacing={0.5}>
            <Typography variant="body2" fontWeight={600} color="#0F172A">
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
            control={
              <Checkbox
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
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
