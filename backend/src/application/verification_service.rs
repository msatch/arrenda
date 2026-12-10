use crate::domain::chile::verification::{run_verification_checks, VerificationInput};
use crate::domain::entities::VerificationCheck;

/// Application service orchestrating deterministic Chilean applicant verification.
#[derive(Debug, Default, Clone)]
pub struct VerificationService;

impl VerificationService {
    pub fn new() -> Self {
        Self
    }

    /// Evaluates all deterministic rules (rent ratio, Liquidación ↔ AFP, RUT consistency,
    /// document freshness, AFP continuity) and returns objective review signals.
    pub fn evaluate(&self, input: &VerificationInput) -> Vec<VerificationCheck> {
        run_verification_checks(input)
    }
}
