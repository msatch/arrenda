import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import { PublicCardSkeleton } from '../../shared/components/PageSkeleton';
import type { Document, EmploymentType, ParticipantRole } from '../../shared/types/domain';
import { designTokens } from '../../theme';
import {
  acceptApplicationConsent,
  addDelegateParticipant,
  getResumeApplication,
  type ResumeApplicationResponse,
} from './api';
import {
  getEmploymentLabel,
  getRequiredDocsForEmployment,
  LEY_21719_CONSENT_TEXT,
} from './chileanDocs';
import { DocumentChecklistCard } from './components/DocumentChecklistCard';

export function ResumeApplicationPage() {
  const { resumeToken = '' } = useParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ResumeApplicationResponse | null>(null);

  const [consentChecked, setConsentChecked] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Add delegate form state
  const [delegateRole, setDelegateRole] = useState<Exclude<ParticipantRole, 'primary'>>('aval');
  const [delegateName, setDelegateName] = useState('');
  const [delegateEmployment, setDelegateEmployment] = useState<EmploymentType>('dependent');
  const [addingDelegate, setAddingDelegate] = useState(false);
  const [delegateError, setDelegateError] = useState<string | null>(null);
  const [generatedDelegateUrl, setGeneratedDelegateUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getResumeApplication(resumeToken)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch(() => {
        if (!active) return;
        setError('No pudimos cargar tu postulación. Verifica que el enlace sea correcto.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [resumeToken]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS test environments
    }
  };

  const handleAcceptConsent = async () => {
    if (!consentChecked || !data) return;
    setSavingConsent(true);
    try {
      const res = await acceptApplicationConsent(resumeToken);
      setData({
        ...data,
        application: {
          ...data.application,
          consent_accepted_at: res.consent_accepted_at,
        },
      });
    } catch {
      setError('No pudimos registrar tu autorización. Intenta nuevamente.');
    } finally {
      setSavingConsent(false);
    }
  };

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

  const handleAddDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDelegateError(null);

    if (!delegateName.trim()) {
      setDelegateError('Ingresa el nombre del co-postulante o aval.');
      return;
    }

    setAddingDelegate(true);
    try {
      const res = await addDelegateParticipant(resumeToken, {
        role: delegateRole,
        full_name: delegateName.trim(),
        employment_type: delegateEmployment,
      });

      const fallbackUrl = `${window.location.origin}/delegate/${res.delegate_token}`;
      setGeneratedDelegateUrl(res.delegate_url || fallbackUrl);
      setDelegateName('');

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          participants: [...prev.participants, res.participant],
        };
      });
    } catch (err) {
      setDelegateError(
        err instanceof Error
          ? err.message
          : 'No pudimos generar el enlace privado. Intenta nuevamente.',
      );
    } finally {
      setAddingDelegate(false);
    }
  };

  if (loading) {
    return <PublicCardSkeleton rows={4} />;
  }

  if (error || !data) {
    return (
      <Alert severity="error" variant="outlined">
        {error ?? 'Postulación no encontrada.'}
      </Alert>
    );
  }

  const { application, property, primary_participant, participants, documents } = data;
  const hasConsent = Boolean(application.consent_accepted_at);
  const requiredDocs =
    data.required_docs && data.required_docs.length > 0
      ? data.required_docs
      : getRequiredDocsForEmployment(
          primary_participant.employment_type,
          property.rules?.required_docs,
        );

  const resumeUrl = `${window.location.origin}/apply/${resumeToken}`;
  const delegates = participants.filter((p) => p.role !== 'primary');

  return (
    <Stack spacing={3}>
      {/* Header & Save/Resume */}
      <Card variant="outlined" sx={{ overflow: 'hidden' }}>
        <Box sx={{ bgcolor: designTokens.navy, color: '#FFFFFF', px: 2.5, py: 2 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
          >
            <Typography variant="h6" fontWeight={700} color="#FFFFFF">
              Postulación: {property.title}
            </Typography>
            <Chip
              size="small"
              label={
                application.status === 'ready_for_review'
                  ? 'Lista para revisión'
                  : 'Documentos pendientes'
              }
              sx={{
                bgcolor:
                  application.status === 'ready_for_review'
                    ? designTokens.emeraldSoft
                    : designTokens.onNavySubtle,
                color:
                  application.status === 'ready_for_review'
                    ? designTokens.emeraldText
                    : '#FFFFFF',
                fontWeight: 600,
              }}
            />
          </Stack>
          <Typography variant="caption" sx={{ color: designTokens.onNavyMuted }}>
            {property.comuna} · Perfil: {getEmploymentLabel(primary_participant.employment_type)}
          </Typography>
        </Box>
        <CardContent
          sx={{
            py: 1.5,
            px: 2.5,
            bgcolor: designTokens.surfaceSubtle,
            '&:last-child': { pb: 1.5 },
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
          >
            <Typography variant="caption" color="text.secondary">
              Tu progreso se guarda automáticamente con cada archivo subido.
            </Typography>
            <Button
              size="small"
              variant="outlined"
              startIcon={<ContentCopyIcon />}
              onClick={() => void handleCopy(resumeUrl, 'resume')}
            >
              {copiedKey === 'resume'
                ? 'Enlace copiado'
                : 'Copiar enlace para continuar después'}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {/* Ley 21.719 Consent Gate */}
      {!hasConsent && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="subtitle1" fontWeight={600}>
                Autorización de privacidad (Ley 21.719)
              </Typography>
              <FormControlLabel
                sx={{ alignItems: 'flex-start' }}
                control={
                  <Checkbox
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    sx={{ pt: 0, mr: 0.5 }}
                  />
                }
                label={<Typography variant="body2">{LEY_21719_CONSENT_TEXT}</Typography>}
              />
              <Button
                variant="contained"
                disabled={!consentChecked || savingConsent}
                onClick={() => void handleAcceptConsent()}
              >
                {savingConsent ? 'Guardando autorización...' : 'Aceptar y habilitar carga'}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Primary Applicant Document Checklist */}
      <Box>
        <Typography variant="subtitle1" fontWeight={600} mb={1.5}>
          Tus documentos ({primary_participant.full_name})
        </Typography>
        <DocumentChecklistCard
          tokenType="resume"
          token={resumeToken}
          participantId={primary_participant.id}
          requiredDocs={requiredDocs}
          documents={documents}
          disabled={!hasConsent}
          onDocumentUpdated={handleDocumentUpdated}
        />
      </Box>

      <Divider />

      {/* Invite Co-applicant / Aval */}
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <PersonAddAlt1OutlinedIcon fontSize="small" color="primary" />
              <Typography variant="subtitle1" fontWeight={600}>
                Invitar Co-postulante / Aval
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Genera un enlace privado para que tu aval o co-postulante suba sus documentos de
              forma independiente. Nunca compartiremos tus archivos con ellos ni los suyos contigo.
            </Typography>

            {delegates.length > 0 && (
              <Stack spacing={1}>
                {delegates.map((delegate) => {
                  const summary = data.delegate_summaries?.find(
                    (s) => s.participant_id === delegate.id,
                  );
                  const roleLabel =
                    delegate.role === 'aval' ? 'Aval' : 'Co-postulante (Complemento de renta)';
                  const delegateLink = delegate.delegate_token
                    ? `${window.location.origin}/delegate/${delegate.delegate_token}`
                    : null;

                  return (
                    <Alert
                      key={delegate.id}
                      severity="info"
                      variant="outlined"
                      action={
                        delegateLink ? (
                          <Button
                            size="small"
                            color="inherit"
                            onClick={() => void handleCopy(delegateLink, delegate.id)}
                          >
                            {copiedKey === delegate.id ? 'Copiado' : 'Copiar enlace'}
                          </Button>
                        ) : undefined
                      }
                    >
                      <Typography variant="body2" fontWeight={600}>
                        {roleLabel}: {delegate.full_name}
                      </Typography>
                      {summary && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {summary.completed_docs} de {summary.required_docs} documentos listos
                        </Typography>
                      )}
                    </Alert>
                  );
                })}
              </Stack>
            )}

            {delegateError && <Alert severity="error">{delegateError}</Alert>}

            {generatedDelegateUrl && (
              <Alert
                severity="success"
                action={
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<ContentCopyIcon />}
                    onClick={() => void handleCopy(generatedDelegateUrl, 'new-delegate')}
                  >
                    {copiedKey === 'new-delegate'
                      ? 'Copiado'
                      : 'Copiar enlace privado'}
                  </Button>
                }
              >
                Enlace privado creado: {generatedDelegateUrl}
              </Alert>
            )}

            <Box component="form" onSubmit={handleAddDelegate} noValidate>
              <Stack spacing={2}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    select
                    label="Rol"
                    value={delegateRole}
                    onChange={(e) =>
                      setDelegateRole(e.target.value as Exclude<ParticipantRole, 'primary'>)
                    }
                    fullWidth
                  >
                    <MenuItem value="aval">Aval / Codeudor Solidario</MenuItem>
                    <MenuItem value="co_applicant">Co-postulante (Complemento de renta)</MenuItem>
                  </TextField>

                  <TextField
                    select
                    label="Perfil laboral"
                    value={delegateEmployment}
                    onChange={(e) => setDelegateEmployment(e.target.value as EmploymentType)}
                    fullWidth
                  >
                    <MenuItem value="dependent">Trabajador Dependiente</MenuItem>
                    <MenuItem value="independent">Independiente / Honorarios / Empresa</MenuItem>
                    <MenuItem value="mixed">Mixto</MenuItem>
                  </TextField>
                </Stack>

                <TextField
                  label="Nombre completo del Aval o Co-postulante"
                  autoComplete="name"
                  value={delegateName}
                  onChange={(e) => setDelegateName(e.target.value)}
                  fullWidth
                />

                <Button type="submit" variant="outlined" disabled={addingDelegate}>
                  {addingDelegate
                    ? 'Generando enlace...'
                    : 'Generar enlace privado para Aval / Co-postulante'}
                </Button>
              </Stack>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
