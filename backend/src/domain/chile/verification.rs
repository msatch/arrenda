use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::chile::income::{calculate_income_ratio, ApplicantIncomeSeries, RentSpec};
use crate::domain::chile::rut::Rut;
use crate::domain::entities::{VerificationCheck, VerificationSeverity};

/// Extracted paystub (`liquidación de sueldo`) summary for one month.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaystubRecord {
    /// Period label, e.g. `"2026-10"`.
    pub period: String,
    pub employee_rut: String,
    pub employer_rut: String,
    pub net_income_clp: i64,
    pub taxable_income_clp: i64,
}

/// Extracted AFP contribution (`cotización AFP`) record for one month.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AfpContributionRecord {
    /// Period label, e.g. `"2026-10"`.
    pub period: String,
    pub employer_rut: String,
    pub taxable_income_clp: i64,
    /// `true` if declared & paid; `false` if declared and unpaid (`declarada y no pagada`).
    pub paid: bool,
}

/// Structured input to the deterministic verification engine.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VerificationInput {
    pub application_id: Uuid,
    pub broker_id: Uuid,
    pub evaluation_date: NaiveDate,
    pub rent: RentSpec,
    pub required_multiplier: f64,
    pub allow_co_applicant: bool,
    pub min_tenure_months: u32,
    /// Declared primary applicant RUT (from intake form / cédula).
    pub primary_rut: String,
    /// Optional RUTs extracted from other documents (AFP, Dicom, contrato) for cross-checking.
    pub document_ruts: Vec<(String, String)>,
    pub cedula_expiry_date: Option<NaiveDate>,
    pub commercial_report_date: Option<NaiveDate>,
    pub paystubs: Vec<PaystubRecord>,
    pub afp_contributions: Vec<AfpContributionRecord>,
    pub co_applicant_net_incomes_clp: Option<Vec<i64>>,
}

/// Maximum allowed relative difference between paystub `renta imponible` and AFP `renta imponible`
/// before flagging an alert (5%).
const TAXABLE_INCOME_TOLERANCE_RATIO: f64 = 0.05;
/// Maximum age in days for a commercial report (Dicom / CMF).
const MAX_COMMERCIAL_REPORT_AGE_DAYS: i64 = 30;

/// Runs all deterministic Chilean verification checks and returns objective signals
/// phrased in natural Chilean real-estate Spanish for broker review.
pub fn run_verification_checks(input: &VerificationInput) -> Vec<VerificationCheck> {
    let mut checks = Vec::new();

    checks.push(check_rent_to_income(input));
    checks.extend(check_paystub_vs_afp(input));
    checks.push(check_identity_rut_consistency(input));
    checks.extend(check_document_freshness(input));
    checks.push(check_afp_continuity(input));

    checks
}

fn make_check(
    input: &VerificationInput,
    code: &str,
    severity: VerificationSeverity,
    title: impl Into<String>,
    detail: impl Into<String>,
) -> VerificationCheck {
    VerificationCheck {
        id: Uuid::new_v4(),
        application_id: input.application_id,
        broker_id: input.broker_id,
        check_code: code.to_string(),
        severity,
        title: title.into(),
        detail: detail.into(),
        broker_override_note: None,
        broker_dismissed: false,
        computed_at: Utc::now(),
    }
}

fn check_rent_to_income(input: &VerificationInput) -> VerificationCheck {
    let primary_series = ApplicantIncomeSeries {
        monthly_net_incomes_clp: input.paystubs.iter().map(|p| p.net_income_clp).collect(),
    };
    let co_series = input
        .co_applicant_net_incomes_clp
        .as_ref()
        .map(|v| ApplicantIncomeSeries {
            monthly_net_incomes_clp: v.clone(),
        });

    match calculate_income_ratio(
        &input.rent,
        input.required_multiplier,
        &primary_series,
        co_series.as_ref(),
        input.allow_co_applicant,
    ) {
        Err(err) => make_check(
            input,
            "INCOME_RATIO",
            VerificationSeverity::Amber,
            "No fue posible calcular relación renta/arriendo",
            format!("Revisar configuración de arriendo o liquidaciones: {err}"),
        ),
        Ok(report) => {
            if report.meets_average_rule && report.meets_minimum_rule {
                make_check(
                    input,
                    "INCOME_RATIO",
                    VerificationSeverity::Pass,
                    format!("Cumple regla de renta ({:.2}x)", report.average_ratio),
                    format!(
                        "Renta líquida promedio ${} CLP (mínima ${} CLP) frente a obligación mensual de ${} CLP (mínimo requerido {:.1}x).",
                        report.combined_average_income_clp,
                        report.combined_minimum_income_clp,
                        report.monthly_obligation_clp,
                        report.required_multiplier
                    ),
                )
            } else if report.meets_average_rule && !report.meets_minimum_rule {
                make_check(
                    input,
                    "INCOME_RATIO",
                    VerificationSeverity::Amber,
                    format!(
                        "Cumple promedio ({:.2}x), pero mes más bajo es {:.2}x",
                        report.average_ratio, report.minimum_ratio
                    ),
                    format!(
                        "Renta líquida promedio ${} CLP cumple {:.1}x, pero el mes más bajo (${} CLP) queda bajo el umbral. Revisar bonos o renta variable.",
                        report.combined_average_income_clp,
                        report.required_multiplier,
                        report.combined_minimum_income_clp
                    ),
                )
            } else {
                make_check(
                    input,
                    "INCOME_RATIO",
                    VerificationSeverity::Red,
                    format!(
                        "Renta líquida bajo el umbral ({:.2}x vs {:.1}x)",
                        report.average_ratio, report.required_multiplier
                    ),
                    format!(
                        "Renta líquida promedio ${} CLP sobre obligación mensual de ${} CLP no alcanza el {:.1}x configurado por el corredor.",
                        report.combined_average_income_clp,
                        report.monthly_obligation_clp,
                        report.required_multiplier
                    ),
                )
            }
        }
    }
}

fn check_paystub_vs_afp(input: &VerificationInput) -> Vec<VerificationCheck> {
    if input.paystubs.is_empty() || input.afp_contributions.is_empty() {
        return vec![make_check(
            input,
            "LIQUIDACION_AFP_CROSSCHECK",
            VerificationSeverity::Amber,
            "Cruce Liquidación ↔ AFP pendiente",
            "Faltan liquidaciones de sueldo o certificado de cotizaciones AFP para ejecutar el cruce.",
        )];
    }

    let mut employer_mismatches = Vec::new();
    let mut taxable_mismatches = Vec::new();
    let mut matched_periods = 0usize;

    for paystub in &input.paystubs {
        if let Some(afp) = input
            .afp_contributions
            .iter()
            .find(|a| a.period == paystub.period)
        {
            matched_periods += 1;

            let paystub_emp = Rut::parse(&paystub.employer_rut).ok();
            let afp_emp = Rut::parse(&afp.employer_rut).ok();
            if paystub_emp != afp_emp || paystub_emp.is_none() {
                employer_mismatches.push(format!(
                    "{}: liquidación {} vs AFP {}",
                    paystub.period, paystub.employer_rut, afp.employer_rut
                ));
            }

            let max_val = paystub.taxable_income_clp.max(afp.taxable_income_clp).max(1) as f64;
            let diff = (paystub.taxable_income_clp - afp.taxable_income_clp).abs() as f64;
            if (diff / max_val) > TAXABLE_INCOME_TOLERANCE_RATIO {
                taxable_mismatches.push(format!(
                    "{}: liquidación ${} CLP vs AFP ${} CLP",
                    paystub.period, paystub.taxable_income_clp, afp.taxable_income_clp
                ));
            }
        }
    }

    if matched_periods == 0 {
        return vec![make_check(
            input,
            "LIQUIDACION_AFP_CROSSCHECK",
            VerificationSeverity::Amber,
            "Sin períodos coincidentes entre liquidaciones y AFP",
            "Los meses de las liquidaciones subidas no coinciden con los períodos informados en el certificado AFP.",
        )];
    }

    let mut out = Vec::new();

    if employer_mismatches.is_empty() {
        out.push(make_check(
            input,
            "LIQUIDACION_AFP_EMPLOYER",
            VerificationSeverity::Pass,
            "Empleador coincide entre liquidación y AFP",
            format!("RUT del empleador verificado en {matched_periods} período(s) coincidente(s)."),
        ));
    } else {
        out.push(make_check(
            input,
            "LIQUIDACION_AFP_EMPLOYER",
            VerificationSeverity::Red,
            "Empleador en liquidación difiere de AFP",
            format!(
                "Diferencia de RUT empleador detectada para revisión del corredor: {}.",
                employer_mismatches.join("; ")
            ),
        ));
    }

    if taxable_mismatches.is_empty() {
        out.push(make_check(
            input,
            "LIQUIDACION_AFP_TAXABLE",
            VerificationSeverity::Pass,
            "Renta imponible consistente entre liquidación y AFP",
            format!("Montos de renta imponible alineados dentro de tolerancia en {matched_periods} período(s)."),
        ));
    } else {
        out.push(make_check(
            input,
            "LIQUIDACION_AFP_TAXABLE",
            VerificationSeverity::Red,
            "La renta imponible en liquidación difiere de la cotización AFP",
            format!(
                "Señal de revisión prioritaria — diferencias superiores al 5%: {}.",
                taxable_mismatches.join("; ")
            ),
        ));
    }

    out
}

fn check_identity_rut_consistency(input: &VerificationInput) -> VerificationCheck {
    let primary = match Rut::parse(&input.primary_rut) {
        Ok(r) => r,
        Err(_) => {
            return make_check(
                input,
                "IDENTITY_RUT_CONSISTENCY",
                VerificationSeverity::Red,
                "RUT del postulante inválido",
                format!(
                    "El RUT principal '{}' no supera la validación Módulo 11.",
                    input.primary_rut
                ),
            );
        }
    };

    let mut mismatches = Vec::new();

    for (source, raw_rut) in &input.document_ruts {
        match Rut::parse(raw_rut) {
            Ok(parsed) if parsed == primary => {}
            _ => mismatches.push(format!("{source}: '{raw_rut}'")),
        }
    }

    for paystub in &input.paystubs {
        match Rut::parse(&paystub.employee_rut) {
            Ok(parsed) if parsed == primary => {}
            _ => mismatches.push(format!(
                "liquidación {}: '{}'",
                paystub.period, paystub.employee_rut
            )),
        }
    }

    if mismatches.is_empty() {
        make_check(
            input,
            "IDENTITY_RUT_CONSISTENCY",
            VerificationSeverity::Pass,
            format!("RUT consistente en todos los documentos ({primary})"),
            "El RUT validado coincide entre cédula, liquidaciones y respaldos cargados.",
        )
    } else {
        make_check(
            input,
            "IDENTITY_RUT_CONSISTENCY",
            VerificationSeverity::Red,
            "Inconsistencia de RUT entre documentos",
            format!(
                "El RUT principal ({primary}) difiere en: {}.",
                mismatches.join("; ")
            ),
        )
    }
}

fn check_document_freshness(input: &VerificationInput) -> Vec<VerificationCheck> {
    let mut out = Vec::new();

    if let Some(expiry) = input.cedula_expiry_date {
        if expiry < input.evaluation_date {
            out.push(make_check(
                input,
                "CEDULA_EXPIRY",
                VerificationSeverity::Red,
                "Cédula de identidad vencida",
                format!(
                    "La cédula venció el {expiry}. Solicitar documento vigente o comprobante de renovación."
                ),
            ));
        } else {
            out.push(make_check(
                input,
                "CEDULA_EXPIRY",
                VerificationSeverity::Pass,
                "Cédula de identidad vigente",
                format!("Documento vigente hasta el {expiry}."),
            ));
        }
    }

    if let Some(report_date) = input.commercial_report_date {
        let age_days = (input.evaluation_date - report_date).num_days();
        if age_days > MAX_COMMERCIAL_REPORT_AGE_DAYS {
            out.push(make_check(
                input,
                "COMMERCIAL_REPORT_FRESHNESS",
                VerificationSeverity::Amber,
                format!("Informe comercial con más de {MAX_COMMERCIAL_REPORT_AGE_DAYS} días"),
                format!(
                    "Emitido el {report_date} ({age_days} días de antigüedad). Se recomienda solicitar un informe actualizado."
                ),
            ));
        } else {
            out.push(make_check(
                input,
                "COMMERCIAL_REPORT_FRESHNESS",
                VerificationSeverity::Pass,
                "Informe comercial vigente",
                format!("Emitido el {report_date} ({age_days} días de antigüedad)."),
            ));
        }
    }

    out
}

fn check_afp_continuity(input: &VerificationInput) -> VerificationCheck {
    let total = input.afp_contributions.len() as u32;
    let unpaid = input.afp_contributions.iter().filter(|c| !c.paid).count();

    if total == 0 {
        return make_check(
            input,
            "AFP_CONTINUITY",
            VerificationSeverity::Amber,
            "Sin cotizaciones AFP registradas",
            "No se encontraron meses cotizados en el certificado AFP cargado.",
        );
    }

    if unpaid > 0 {
        return make_check(
            input,
            "AFP_CONTINUITY",
            VerificationSeverity::Amber,
            format!("Cotizaciones AFP declaradas y no pagadas ({unpaid})"),
            format!(
                "Se registran {total} meses en el certificado AFP, pero {unpaid} período(s) figuran declarados y no pagados."
            ),
        );
    }

    if total < input.min_tenure_months {
        return make_check(
            input,
            "AFP_CONTINUITY",
            VerificationSeverity::Amber,
            format!(
                "Antigüedad AFP bajo mínimo ({total}/{} meses)",
                input.min_tenure_months
            ),
            format!(
                "El certificado AFP muestra {total} meses pagados frente al mínimo de {} meses configurado.",
                input.min_tenure_months
            ),
        );
    }

    make_check(
        input,
        "AFP_CONTINUITY",
        VerificationSeverity::Pass,
        format!("Continuidad AFP verificada ({total} meses pagados)"),
        "Cotizaciones pagadas de forma continua sin lagunas declaradas impagas.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::entities::RentCurrency;

    fn base_passing_input() -> VerificationInput {
        VerificationInput {
            application_id: Uuid::new_v4(),
            broker_id: Uuid::new_v4(),
            evaluation_date: NaiveDate::from_ymd_opt(2026, 11, 15).unwrap(),
            rent: RentSpec {
                rent_amount: 600_000.0,
                rent_currency: RentCurrency::Clp,
                uf_value_clp: None,
                common_expenses_clp: 100_000,
                include_common_expenses: false,
            },
            required_multiplier: 3.0,
            allow_co_applicant: true,
            min_tenure_months: 6,
            primary_rut: "12.345.678-5".to_string(),
            document_ruts: vec![
                ("afp_12m".to_string(), "12345678-5".to_string()),
                ("dicom_cmf".to_string(), "12.345.678-5".to_string()),
            ],
            cedula_expiry_date: Some(NaiveDate::from_ymd_opt(2029, 5, 1).unwrap()),
            commercial_report_date: Some(NaiveDate::from_ymd_opt(2026, 11, 1).unwrap()),
            paystubs: vec![
                PaystubRecord {
                    period: "2026-10".to_string(),
                    employee_rut: "12.345.678-5".to_string(),
                    employer_rut: "76.000.006-K".to_string(),
                    net_income_clp: 2_000_000,
                    taxable_income_clp: 2_400_000,
                },
                PaystubRecord {
                    period: "2026-09".to_string(),
                    employee_rut: "12.345.678-5".to_string(),
                    employer_rut: "76.000.006-K".to_string(),
                    net_income_clp: 2_000_000,
                    taxable_income_clp: 2_400_000,
                },
            ],
            afp_contributions: (1..=12)
                .map(|m| AfpContributionRecord {
                    period: format!("2026-{m:02}"),
                    employer_rut: "76000006-k".to_string(),
                    taxable_income_clp: 2_400_000,
                    paid: true,
                })
                .collect(),
            co_applicant_net_incomes_clp: None,
        }
    }

    #[test]
    fn clean_chilean_application_passes_all_checks() {
        let input = base_passing_input();
        let checks = run_verification_checks(&input);

        assert!(
            checks
                .iter()
                .all(|c| c.severity == VerificationSeverity::Pass),
            "expected all checks to pass, got: {checks:#?}"
        );
    }

    #[test]
    fn detects_inflated_paystub_taxable_income_and_employer_mismatch() {
        let mut input = base_passing_input();
        input.paystubs[0].taxable_income_clp = 3_200_000; // Inflated vs 2_400_000 AFP
        input.paystubs[0].employer_rut = "76.000.000-0".to_string(); // Different employer

        let checks = run_verification_checks(&input);

        let employer_check = checks
            .iter()
            .find(|c| c.check_code == "LIQUIDACION_AFP_EMPLOYER")
            .unwrap();
        assert_eq!(employer_check.severity, VerificationSeverity::Red);
        assert!(employer_check.title.contains("Empleador en liquidación difiere de AFP"));

        let taxable_check = checks
            .iter()
            .find(|c| c.check_code == "LIQUIDACION_AFP_TAXABLE")
            .unwrap();
        assert_eq!(taxable_check.severity, VerificationSeverity::Red);
        assert!(taxable_check
            .title
            .contains("La renta imponible en liquidación difiere de la cotización AFP"));
    }

    #[test]
    fn flags_stale_commercial_report_expired_cedula_and_unpaid_afp() {
        let mut input = base_passing_input();
        input.cedula_expiry_date = Some(NaiveDate::from_ymd_opt(2025, 1, 1).unwrap());
        input.commercial_report_date = Some(NaiveDate::from_ymd_opt(2026, 9, 1).unwrap());
        input.afp_contributions[0].paid = false;

        let checks = run_verification_checks(&input);

        let cedula = checks
            .iter()
            .find(|c| c.check_code == "CEDULA_EXPIRY")
            .unwrap();
        assert_eq!(cedula.severity, VerificationSeverity::Red);

        let dicom = checks
            .iter()
            .find(|c| c.check_code == "COMMERCIAL_REPORT_FRESHNESS")
            .unwrap();
        assert_eq!(dicom.severity, VerificationSeverity::Amber);

        let afp = checks
            .iter()
            .find(|c| c.check_code == "AFP_CONTINUITY")
            .unwrap();
        assert_eq!(afp.severity, VerificationSeverity::Amber);
    }

    #[test]
    fn flags_identity_rut_mismatch_across_documents() {
        let mut input = base_passing_input();
        input
            .document_ruts
            .push(("dicom_cmf".to_string(), "11.111.111-1".to_string()));

        let checks = run_verification_checks(&input);
        let rut_check = checks
            .iter()
            .find(|c| c.check_code == "IDENTITY_RUT_CONSISTENCY")
            .unwrap();
        assert_eq!(rut_check.severity, VerificationSeverity::Red);
    }
}
