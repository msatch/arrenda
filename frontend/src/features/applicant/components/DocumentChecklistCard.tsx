import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import type { Document, DocumentType } from '../../../shared/types/domain';
import {
  completePublicDocumentUpload,
  presignPublicDocumentUpload,
  uploadFileToPresignedUrl,
} from '../api';
import {
  ALLOWED_MIME_TYPES,
  DOCUMENT_GUIDES,
  MAX_FILE_SIZE_BYTES,
} from '../chileanDocs';

interface DocumentChecklistCardProps {
  tokenType: 'resume' | 'delegate';
  token: string;
  participantId: string;
  requiredDocs: DocumentType[];
  documents: Document[];
  disabled?: boolean;
  onDocumentUpdated: (doc: Document) => void;
}

export function DocumentChecklistCard({
  tokenType,
  token,
  participantId,
  requiredDocs,
  documents,
  disabled = false,
  onDocumentUpdated,
}: DocumentChecklistCardProps) {
  const [openTips, setOpenTips] = useState<Record<string, boolean>>({});
  const [uploadingType, setUploadingType] = useState<DocumentType | null>(null);
  const [feedbackByType, setFeedbackByType] = useState<
    Record<string, { severity: 'success' | 'warning' | 'error'; message: string }>
  >({});

  const latestByType = new Map<DocumentType, Document>();
  for (const doc of documents) {
    if (doc.participant_id === participantId) {
      latestByType.set(doc.doc_type, doc);
    }
  }

  const completedCount = requiredDocs.filter((docType) => {
    const doc = latestByType.get(docType);
    return doc?.upload_status === 'valid' || doc?.upload_status === 'uploaded';
  }).length;

  const progressPercent =
    requiredDocs.length > 0 ? Math.round((completedCount / requiredDocs.length) * 100) : 0;

  const toggleTip = (docType: DocumentType) => {
    setOpenTips((prev) => ({ ...prev, [docType]: !prev[docType] }));
  };

  const handleFileChange = async (docType: DocumentType, file: File | null) => {
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFeedbackByType((prev) => ({
        ...prev,
        [docType]: {
          severity: 'error',
          message: 'Formato no permitido. Sube un archivo PDF, JPG o PNG.',
        },
      }));
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFeedbackByType((prev) => ({
        ...prev,
        [docType]: {
          severity: 'error',
          message: 'El archivo supera el límite de 15 MB.',
        },
      }));
      return;
    }

    setUploadingType(docType);
    setFeedbackByType((prev) => {
      const next = { ...prev };
      delete next[docType];
      return next;
    });

    try {
      const presign = await presignPublicDocumentUpload({
        token_type: tokenType,
        token,
        participant_id: participantId,
        doc_type: docType,
        mime_type: file.type as 'application/pdf' | 'image/jpeg' | 'image/png',
        file_size_bytes: file.size,
      });

      await uploadFileToPresignedUrl(presign.upload_url, file);

      const completion = await completePublicDocumentUpload(presign.document_id, {
        token_type: tokenType,
        token,
      });

      onDocumentUpdated(completion.document);

      if (
        completion.document.upload_status === 'rejected_unreadable' ||
        completion.document.upload_status === 'wrong_type'
      ) {
        setFeedbackByType((prev) => ({
          ...prev,
          [docType]: {
            severity: 'warning',
            message:
              completion.sanity_feedback ??
              completion.document.rejection_reason ??
              'El documento no pudo validarse. Por favor súbelo nuevamente.',
          },
        }));
      } else {
        setFeedbackByType((prev) => ({
          ...prev,
          [docType]: {
            severity: 'success',
            message: completion.sanity_feedback ?? 'Documento recibido y validado correctamente.',
          },
        }));
      }
    } catch (err) {
      setFeedbackByType((prev) => ({
        ...prev,
        [docType]: {
          severity: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Ocurrió un error al subir el archivo. Intenta nuevamente.',
        },
      }));
    } finally {
      setUploadingType(null);
    }
  };

  return (
    <Stack spacing={2}>
      <Box
        sx={{
          p: 2,
          borderRadius: 2,
          border: '1px solid #E2E8F0',
          bgcolor: '#F8FAFC',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
          <Typography variant="subtitle2" fontWeight={700} color="#0F172A">
            {completedCount} de {requiredDocs.length} documentos listos
          </Typography>
          <Typography
            variant="caption"
            fontWeight={700}
            color="#059669"
            sx={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {progressPercent}%
          </Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={progressPercent}
          sx={{
            height: 8,
            borderRadius: 99,
            bgcolor: '#E2E8F0',
            '& .MuiLinearProgress-bar': {
              borderRadius: 99,
              bgcolor: '#059669',
            },
          }}
        />
      </Box>

      {requiredDocs.map((docType) => {
        const guide = DOCUMENT_GUIDES[docType];
        const existingDoc = latestByType.get(docType);
        const isUploading = uploadingType === docType;
        const feedback = feedbackByType[docType];

        const statusChip = (() => {
          if (isUploading) {
            return <Chip size="small" icon={<HourglassEmptyIcon />} label="Validando..." />;
          }
          if (!existingDoc) {
            return <Chip size="small" variant="outlined" label="Pendiente" />;
          }
          switch (existingDoc.upload_status) {
            case 'valid':
            case 'uploaded':
              return (
                <Chip
                  size="small"
                  color="success"
                  icon={<CheckCircleOutlineIcon />}
                  label="Aceptado"
                />
              );
            case 'processing':
              return <Chip size="small" icon={<HourglassEmptyIcon />} label="Validando..." />;
            case 'rejected_unreadable':
            case 'wrong_type':
              return (
                <Chip
                  size="small"
                  color="warning"
                  icon={<ErrorOutlineIcon />}
                  label="Revisar archivo"
                />
              );
          }
        })();

        return (
          <Card key={docType} variant="outlined">
            <CardContent>
              <Stack spacing={1.5}>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="flex-start"
                  spacing={1}
                >
                  <Box>
                    <Typography variant="subtitle2" fontWeight={600}>
                      {guide.label}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {guide.description}
                    </Typography>
                  </Box>
                  {statusChip}
                </Stack>

                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  <Button
                    component="label"
                    variant={existingDoc?.upload_status === 'valid' ? 'outlined' : 'contained'}
                    size="small"
                    startIcon={<CloudUploadOutlinedIcon />}
                    disabled={disabled || isUploading}
                  >
                    {existingDoc ? 'Reemplazar archivo' : 'Subir archivo'}
                    <input
                      type="file"
                      hidden
                      accept="application/pdf,image/jpeg,image/png"
                      aria-label={`Subir ${guide.label}`}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handleFileChange(docType, file);
                        e.target.value = '';
                      }}
                    />
                  </Button>

                  <Button
                    size="small"
                    variant="text"
                    startIcon={<HelpOutlineIcon />}
                    onClick={() => toggleTip(docType)}
                  >
                    ¿Dónde lo descargo?
                  </Button>
                </Stack>

                <Collapse in={Boolean(openTips[docType])}>
                  <Alert severity="info" variant="outlined">
                    {guide.downloadTip}
                  </Alert>
                </Collapse>

                {feedback && <Alert severity={feedback.severity}>{feedback.message}</Alert>}

                {!feedback && existingDoc?.rejection_reason && (
                  <Alert severity="warning">{existingDoc.rejection_reason}</Alert>
                )}
              </Stack>
            </CardContent>
          </Card>
        );
      })}
    </Stack>
  );
}
