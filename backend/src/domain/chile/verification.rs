use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::chile::income::{calculate_income_ratio, ApplicantIncomeSeries, RentSpec};
use crate::domain::chile::rut::Rut;
use crate::domain::entities::{VerificationCheck, VerificationSeverity};

/// Extracted paystub (`liquidación de sueldo`) summary for one month.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaystubRecord {
    pub period: String,
    pub employee_rut: String,
    pub employer_rut: String,
    pub net_income_clp: i64,
    pub taxable_income_clp: i64,
    #[serde(default)]
    pub pdf_producer: Option<String>,
}

/// Extracted AFP contribution (`cotización AFP`) record for one month.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AfpContributionRecord {
    pub period: String,
    pub employer_rut: String,
    pub taxable_income_clp: i64,
    /// `true` if declared & paid; `false` if declared and unpaid (`declarada y no pagada`).
    pub paid: bool,
}

/// Extracted commercial/credit report (`Dicom / Destácame / CMF`) summary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommercialReportRecord {
    pub report_date: NaiveDate,
    pub total_overdue_clp: i64,
    pub active_adverse_records: u32,
}

/// Structured input to the deterministic 7-rule verification engine (Spec 03).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VerificationInput {
    pub application_id: Uuid,
    pub broker_id: Uuid,
    pub evaluation_date: NaiveDate,
    pub rent: RentSpec,
    pub required_multiplier: f64,
    pub allow_co_applicant: bool,
    pub min_tenure_months: u32,
    pub primary_rut: String,
    #[serde(default)]
    pub primary_name: Option<String>,
    pub document_ruts: Vec<(String, String)>,
    #[serde(default)]
    pub document_names: Vec<(String, String)>,
    pub cedula_expiry_date: Option<NaiveDate>,
    pub commercial_report_date: Option<NaiveDate>,
    #[serde(default)]
    pub commercial_report: Option<CommercialReportRecord>,
    pub paystubs: Vec<PaystubRecord>,
    pub afp_contributions: Vec<AfpContributionRecord>,
    #[serde(default)]
    pub independent_monthly_net_clp: Option<i64>,
    pub co_applicant_net_incomes_clp: Option<Vec<i64>>,
}

const TAXABLE_TOLERANCE_PASS: f64 = 0.05;
const TAXABLE_TOLERANCE_AMBER: f64 = 0.15;
const COMMERCIAL_OVERDUE_AMBER_MAX_CLP: i64 = 100_000;
const SUSPICIOUS_PDF_PRODUCERS: [&str; 4] = ["photoshop", "canva", "ilovepdf", "sejda"];

/// Runs all 7 deterministic Chilean verification rules per Spec 03 and returns
/// objective verification signals in natural Chilean Spanish for broker review.
pub fn run_verification_checks(input: &VerificationInput) -> Vec<VerificationCheck> {
    let mut checks = Vec::with_capacity(7);

    checks.push(check_income_ratio(input));
    checks.extend(check_paystub_vs_afp(input));
    checks.push(check_identity_consistency(input));
    checks.push(check_afp_continuity_tenure(input));
    checks.push(check_doc_freshness_integrity(input));
    checks.push(check_commercial_status(input));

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

fn check_income_ratio(input: &VerificationInput) -> VerificationCheck {
    let mut primary_incomes: Vec<i64> = input.paystubs.iter().map(|p| p.net_income_clp).collect();
    if primary_incomes.is_empty() {
        if let Some(indep) = input.independent_monthly_net_clp {
            primary_incomes.push(indep);
        }
    }

    let primary_series = ApplicantIncomeSeries {
        monthly_net_incomes_clp: primary_incomes,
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
            format!("Revisar configuración de arriendo o documentos de renta: {err}"),
        ),
        Ok(report) => {
            let mult = report.required_multiplier;
            let pass_min_bar = mult * 0.90;
            let amber_avg_bar = mult * 0.85;

            if report.average_ratio + f64::EPSILON >= mult
                && report.minimum_ratio + f64::EPSILON >= pass_min_bar
            {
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
                        mult,
                    ),
                )
            } else if report.average_ratio + f64::EPSILON >= amber_avg_bar {
                make_check(
                    input,
                    "INCOME_RATIO",
                    VerificationSeverity::Amber,
                    format!(
                        "Renta en rango de revisión ({:.2}x promedio / {:.2}x mínimo)",
                        report.average_ratio, report.minimum_ratio
                    ),
                    format!(
                        "Renta líquida promedio ${} CLP y mínima ${} CLP sobre obligación de ${} CLP (umbral {:.1}x). Revisar bonos o renta variable.",
                        report.combined_average_income_clp,
                        report.combined_minimum_income_clp,
                        report.monthly_obligation_clp,
                        mult,
                    ),
                )
            } else {
                make_check(
                    input,
                    "INCOME_RATIO",
                    VerificationSeverity::Red,
                    format!(
                        "Renta líquida bajo el umbral ({:.2}x vs {:.1}x)",
                        report.average_ratio, mult
                    ),
                    format!(
                        "Renta líquida promedio ${} CLP sobre obligación mensual de ${} CLP no alcanza el {:.1}x configurado por el corredor.",
                        report.combined_average_income_clp,
                        report.monthly_obligation_clp,
                        mult,
                    ),
                )
            }
        }
    }
}

fn check_paystub_vs_afp(input: &VerificationInput) -> Vec<VerificationCheck> {
    if input.paystubs.is_empty() && input.independent_monthly_net_clp.is_some() {
        return vec![
            make_check(
                input,
                "LIQUIDACION_AFP_EMPLOYER",
                VerificationSeverity::Pass,
                "Cruce empleador AFP no aplica (trabajador independiente)",
                "Postulante independiente evaluado mediante respaldos tributarios SII.",
            ),
            make_check(
                input,
                "LIQUIDACION_AFP_TAXABLE",
                VerificationSeverity::Pass,
                "Cruce renta imponible AFP no aplica (trabajador independiente)",
                "Postulante independiente evaluado mediante Carpeta Tributaria / F22.",
            ),
        ];
    }

    if input.paystubs.is_empty() || input.afp_contributions.is_empty() {
        return vec![
            make_check(
                input,
                "LIQUIDACION_AFP_EMPLOYER",
                VerificationSeverity::Amber,
                "Cruce empleador Liquidación ↔ AFP pendiente",
                "Faltan liquidaciones de sueldo o certificado de cotizaciones AFP para validar el empleador.",
            ),
            make_check(
                input,
                "LIQUIDACION_AFP_TAXABLE",
                VerificationSeverity::Amber,
                "Cruce renta imponible Liquidación ↔ AFP pendiente",
                "Faltan liquidaciones de sueldo o certificado de cotizaciones AFP para comparar renta imponible.",
            ),
        ];
    }

    let mut employer_mismatches = Vec::new();
    let mut missing_afp_periods = Vec::new();
    let mut taxable_amber = Vec::new();
    let mut taxable_red = Vec::new();
    let mut matched_periods = 0usize;

    for paystub in &input.paystubs {
        let Some(afp) = input
            .afp_contributions
            .iter()
            .find(|a| a.period == paystub.period)
        else {
            missing_afp_periods.push(paystub.period.clone());
            continue;
        };

        matched_periods += 1;

        let paystub_emp = Rut::parse(&paystub.employer_rut).ok();
        let afp_emp = Rut::parse(&afp.employer_rut).ok();
        if paystub_emp != afp_emp || paystub_emp.is_none() {
            employer_mismatches.push(format!(
                "RUT del empleador en liquidación ({}) difiere del registrado en AFP ({}) para {}",
                paystub.employer_rut, afp.employer_rut, paystub.period
            ));
        }

        let base = afp.taxable_income_clp.max(1) as f64;
        let diff = (paystub.taxable_income_clp - afp.taxable_income_clp).abs() as f64;
        let ratio = diff / base;
        let pct = (ratio * 100.0).round() as i64;

        if ratio > TAXABLE_TOLERANCE_AMBER {
            taxable_red.push(format!(
                "La renta imponible en liquidación de {} (${}) difiere en {}% respecto de la cotización AFP (${})",
                paystub.period, paystub.taxable_income_clp, pct, afp.taxable_income_clp
            ));
        } else if ratio > TAXABLE_TOLERANCE_PASS {
            taxable_amber.push(format!(
                "{}: liquidación ${} vs AFP ${} ({}%)",
                paystub.period, paystub.taxable_income_clp, afp.taxable_income_clp, pct
            ));
        }
    }

    let employer_check = if !employer_mismatches.is_empty() {
        make_check(
            input,
            "LIQUIDACION_AFP_EMPLOYER",
            VerificationSeverity::Red,
            "Empleador en liquidación difiere de AFP",
            format!("{}.", employer_mismatches.join("; ")),
        )
    } else if matched_periods == 0 || !missing_afp_periods.is_empty() {
        make_check(
            input,
            "LIQUIDACION_AFP_EMPLOYER",
            VerificationSeverity::Amber,
            "Período de liquidación aún no figura en certificado AFP",
            format!(
                "Período(s) sin cruce en AFP (puede corresponder a mes reciente no publicado): {}.",
                missing_afp_periods.join(", ")
            ),
        )
    } else {
        make_check(
            input,
            "LIQUIDACION_AFP_EMPLOYER",
            VerificationSeverity::Pass,
            "Empleador coincide entre liquidación y AFP",
            format!(
                "RUT del empleador verificado en {matched_periods} período(s) coincidente(s)."
            ),
        )
    };

    let taxable_check = if !taxable_red.is_empty() {
        make_check(
            input,
            "LIQUIDACION_AFP_TAXABLE",
            VerificationSeverity::Red,
            "La renta imponible en liquidación difiere de la cotización AFP",
            format!("{}.", taxable_red.join("; ")),
        )
    } else if !taxable_amber.is_empty() {
        make_check(
            input,
            "LIQUIDACION_AFP_TAXABLE",
            VerificationSeverity::Amber,
            "Diferencia moderada de renta imponible entre liquidación y AFP",
            format!(
                "Diferencia entre 5% y 15% para revisión del corredor: {}.",
                taxable_amber.join("; ")
            ),
        )
    } else if matched_periods == 0 {
        make_check(
            input,
            "LIQUIDACION_AFP_TAXABLE",
            VerificationSeverity::Amber,
            "Sin períodos coincidentes para comparar renta imponible",
            "Ningún mes de las liquidaciones coincide con los períodos del certificado AFP.",
        )
    } else {
        make_check(
            input,
            "LIQUIDACION_AFP_TAXABLE",
            VerificationSeverity::Pass,
            "Renta imponible consistente entre liquidación y AFP",
            format!(
                "Montos de renta imponible alineados dentro de ±5% en {matched_periods} período(s)."
            ),
        )
    };

    vec![employer_check, taxable_check]
}

fn check_identity_consistency(input: &VerificationInput) -> VerificationCheck {
    let primary = match Rut::parse(&input.primary_rut) {
        Ok(r) => r,
        Err(_) => {
            return make_check(
                input,
                "IDENTITY_CONSISTENCY",
                VerificationSeverity::Red,
                "RUT del postulante inválido",
                format!(
                    "El RUT principal '{}' no supera la validación Módulo 11.",
                    input.primary_rut
                ),
            );
        }
    };

    let mut rut_mismatches = Vec::new();
    for (source, raw_rut) in &input.document_ruts {
        match Rut::parse(raw_rut) {
            Ok(parsed) if parsed == primary => {}
            _ => rut_mismatches.push(format!("{source}: '{raw_rut}'")),
        }
    }
    for paystub in &input.paystubs {
        match Rut::parse(&paystub.employee_rut) {
            Ok(parsed) if parsed == primary => {}
            _ => rut_mismatches.push(format!(
                "liquidación {}: '{}'",
                paystub.period, paystub.employee_rut
            )),
        }
    }

    if !rut_mismatches.is_empty() {
        return make_check(
            input,
            "IDENTITY_CONSISTENCY",
            VerificationSeverity::Red,
            "Inconsistencia de RUT entre documentos",
            format!(
                "El RUT principal ({primary}) difiere en: {}.",
                rut_mismatches.join("; ")
            ),
        );
    }

    if let Some(ref primary_name) = input.primary_name {
        let norm_primary = primary_name.trim().to_lowercase();
        let name_diffs: Vec<String> = input
            .document_names
            .iter()
            .filter(|(_, name)| name.trim().to_lowercase() != norm_primary)
            .map(|(src, name)| format!("{src}: '{name}'"))
            .collect();

        if !name_diffs.is_empty() {
            return make_check(
                input,
                "IDENTITY_CONSISTENCY",
                VerificationSeverity::Amber,
                "Variación menor de nombre con RUT consistente",
                format!(
                    "El RUT ({primary}) coincide, pero el nombre presenta variaciones en: {}.",
                    name_diffs.join("; ")
                ),
            );
        }
    }

    make_check(
        input,
        "IDENTITY_CONSISTENCY",
        VerificationSeverity::Pass,
        format!("Identidad y RUT consistentes ({primary})"),
        "El RUT validado coincide entre cédula, liquidaciones y respaldos cargados.",
    )
}

fn check_afp_continuity_tenure(input: &VerificationInput) -> VerificationCheck {
    if input.afp_contributions.is_empty() && input.independent_monthly_net_clp.is_some() {
        return make_check(
            input,
            "AFP_CONTINUITY_TENURE",
            VerificationSeverity::Pass,
            "Continuidad AFP no requerida (trabajador independiente)",
            "Postulante independiente evaluado mediante continuidad tributaria SII.",
        );
    }

    let total = input.afp_contributions.len() as u32;
    let unpaid = input.afp_contributions.iter().filter(|c| !c.paid).count() as u32;
    let paid = total.saturating_sub(unpaid);

    if paid < input.min_tenure_months || unpaid >= 3 {
        make_check(
            input,
            "AFP_CONTINUITY_TENURE",
            VerificationSeverity::Red,
            format!(
                "Antigüedad o continuidad AFP insuficiente ({paid} pagadas, {unpaid} impagas)"
            ),
            format!(
                "Se registran {paid} cotizaciones pagadas y {unpaid} declaradas no pagadas frente al mínimo de {} meses.",
                input.min_tenure_months
            ),
        )
    } else if unpaid >= 1 || (total < 12 && total >= input.min_tenure_months) {
        make_check(
            input,
            "AFP_CONTINUITY_TENURE",
            VerificationSeverity::Amber,
            format!("Continuidad AFP con observaciones ({paid}/12 meses pagados)"),
            format!(
                "Se registran {paid} meses pagados y {unpaid} período(s) declarado(s) no pagado(s). Revisar con el postulante."
            ),
        )
    } else {
        make_check(
            input,
            "AFP_CONTINUITY_TENURE",
            VerificationSeverity::Pass,
            format!("Continuidad AFP verificada ({paid}/12 meses pagados)"),
            "Cotizaciones pagadas de forma continua sin lagunas declaradas impagas.",
        )
    }
}

fn check_doc_freshness_integrity(input: &VerificationInput) -> VerificationCheck {
    let mut red_reasons = Vec::new();
    let mut amber_reasons = Vec::new();

    if let Some(expiry) = input.cedula_expiry_date {
        if expiry < input.evaluation_date {
            red_reasons.push(format!("Cédula de identidad vencida ({expiry})"));
        }
    }

    let report_date = input
        .commercial_report
        .as_ref()
        .map(|r| r.report_date)
        .or(input.commercial_report_date);

    if let Some(rdate) = report_date {
        let age_days = (input.evaluation_date - rdate).num_days();
        if age_days > 45 {
            red_reasons.push(format!(
                "Informe comercial con {age_days} días de antigüedad (emitido el {rdate})"
            ));
        } else if age_days > 30 {
            amber_reasons.push(format!(
                "Informe comercial con {age_days} días de antigüedad (emitido el {rdate})"
            ));
        }
    }

    for paystub in &input.paystubs {
        if let Some(ref producer) = paystub.pdf_producer {
            let lower = producer.to_lowercase();
            if SUSPICIOUS_PDF_PRODUCERS.iter().any(|s| lower.contains(s)) {
                red_reasons.push(format!(
                    "Metadato de editor detectado en liquidación {} ('{producer}')",
                    paystub.period
                ));
            }
        }
    }

    if !red_reasons.is_empty() {
        make_check(
            input,
            "DOC_FRESHNESS_INTEGRITY",
            VerificationSeverity::Red,
            "Señal de vigencia o integridad documental",
            format!("{}.", red_reasons.join("; ")),
        )
    } else if !amber_reasons.is_empty() {
        make_check(
            input,
            "DOC_FRESHNESS_INTEGRITY",
            VerificationSeverity::Amber,
            "Documento próximo a vencer o desactualizado",
            format!("{}.", amber_reasons.join("; ")),
        )
    } else {
        make_check(
            input,
            "DOC_FRESHNESS_INTEGRITY",
            VerificationSeverity::Pass,
            "Vigencia e integridad documental verificada",
            "Documentos vigentes y sin metadatos de edición sospechosos.",
        )
    }
}

fn check_commercial_status(input: &VerificationInput) -> VerificationCheck {
    let Some(ref report) = input.commercial_report else {
        return make_check(
            input,
            "COMMERCIAL_STATUS",
            VerificationSeverity::Pass,
            "Sin morosidades reportadas",
            "No se registran morosidades activas en los antecedentes comerciales cargados.",
        );
    };

    if report.active_adverse_records == 0 && report.total_overdue_clp == 0 {
        make_check(
            input,
            "COMMERCIAL_STATUS",
            VerificationSeverity::Pass,
            "Sin morosidades ni protestos vigentes",
            format!(
                "Informe comercial del {} con 0 registros adversos y $0 CLP en mora.",
                report.report_date
            ),
        )
    } else if report.active_adverse_records >= 1
        && report.total_overdue_clp > COMMERCIAL_OVERDUE_AMBER_MAX_CLP
    {
        make_check(
            input,
            "COMMERCIAL_STATUS",
            VerificationSeverity::Red,
            format!(
                "Morosidad vigente detectada (${} CLP)",
                report.total_overdue_clp
            ),
            format!(
                "Informe comercial del {} registra {} publicación(es) activa(s) por un total de ${} CLP.",
                report.report_date, report.active_adverse_records, report.total_overdue_clp
            ),
        )
    } else {
        make_check(
            input,
            "COMMERCIAL_STATUS",
            VerificationSeverity::Amber,
            format!(
                "Alerta comercial menor (${} CLP)",
                report.total_overdue_clp
            ),
            format!(
                "Informe comercial del {} registra {} alerta(s) por ${} CLP para revisión del corredor.",
                report.report_date, report.active_adverse_records, report.total_overdue_clp
            ),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::entities::RentCurrency;

    fn fixture_clean_dependent() -> VerificationInput {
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
            primary_name: Some("Camila Rojas Soto".to_string()),
            document_ruts: vec![
                ("afp_12m".to_string(), "12345678-5".to_string()),
                ("dicom_cmf".to_string(), "12.345.678-5".to_string()),
            ],
            document_names: vec![("afp_12m".to_string(), "Camila Rojas Soto".to_string())],
            cedula_expiry_date: Some(NaiveDate::from_ymd_opt(2029, 5, 1).unwrap()),
            commercial_report_date: Some(NaiveDate::from_ymd_opt(2026, 11, 5).unwrap()),
            commercial_report: Some(CommercialReportRecord {
                report_date: NaiveDate::from_ymd_opt(2026, 11, 5).unwrap(),
                total_overdue_clp: 0,
                active_adverse_records: 0,
            }),
            paystubs: vec![
                PaystubRecord {
                    period: "2026-10".to_string(),
                    employee_rut: "12.345.678-5".to_string(),
                    employer_rut: "76.000.006-K".to_string(),
                    net_income_clp: 2_160_000,
                    taxable_income_clp: 2_420_000,
                    pdf_producer: Some("SAP Payroll".to_string()),
                },
                PaystubRecord {
                    period: "2026-09".to_string(),
                    employee_rut: "12.345.678-5".to_string(),
                    employer_rut: "76.000.006-K".to_string(),
                    net_income_clp: 2_160_000,
                    taxable_income_clp: 2_400_000,
                    pdf_producer: Some("SAP Payroll".to_string()),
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
            independent_monthly_net_clp: None,
            co_applicant_net_incomes_clp: None,
        }
    }

    #[test]
    fn clean_dependent_passes_all_7_checks() {
        let checks = run_verification_checks(&fixture_clean_dependent());
        assert_eq!(checks.len(), 7);
        assert!(
            checks
                .iter()
                .all(|c| c.severity == VerificationSeverity::Pass),
            "expected all 7 checks to pass, got: {checks:#?}"
        );
    }

    #[test]
    fn tampered_paystub_vs_afp_triggers_red_signals() {
        let mut input = fixture_clean_dependent();
        input.paystubs[0].taxable_income_clp = 2_100_000;
        input.paystubs[0].pdf_producer = Some("Adobe Photoshop 2025".to_string());
        input.afp_contributions[9].taxable_income_clp = 1_350_000;

        let checks = run_verification_checks(&input);

        let taxable = checks
            .iter()
            .find(|c| c.check_code == "LIQUIDACION_AFP_TAXABLE")
            .unwrap();
        assert_eq!(taxable.severity, VerificationSeverity::Red);
        assert!(taxable.detail.contains("2100000"));
        assert!(taxable.detail.contains("1350000"));

        let integrity = checks
            .iter()
            .find(|c| c.check_code == "DOC_FRESHNESS_INTEGRITY")
            .unwrap();
        assert_eq!(integrity.severity, VerificationSeverity::Red);
    }

    #[test]
    fn independent_sii_clean_passes() {
        let mut input = fixture_clean_dependent();
        input.paystubs.clear();
        input.afp_contributions.clear();
        input.independent_monthly_net_clp = Some(2_400_000);

        let checks = run_verification_checks(&input);
        assert_eq!(checks.len(), 7);
        assert!(checks
            .iter()
            .all(|c| c.severity == VerificationSeverity::Pass));
    }

    #[test]
    fn incomplete_stale_dicom_and_complemento_de_renta() {
        let mut input = fixture_clean_dependent();
        input.rent = RentSpec {
            rent_amount: 700_000.0,
            rent_currency: RentCurrency::Clp,
            uf_value_clp: None,
            common_expenses_clp: 100_000,
            include_common_expenses: true,
        };
        input.paystubs[0].net_income_clp = 1_400_000;
        input.paystubs[1].net_income_clp = 1_400_000;
        input.co_applicant_net_incomes_clp = Some(vec![1_200_000, 1_200_000]);
        input.commercial_report = Some(CommercialReportRecord {
            report_date: NaiveDate::from_ymd_opt(2026, 9, 15).unwrap(),
            total_overdue_clp: 450_000,
            active_adverse_records: 2,
        });

        let checks = run_verification_checks(&input);

        let income = checks
            .iter()
            .find(|c| c.check_code == "INCOME_RATIO")
            .unwrap();
        assert_eq!(income.severity, VerificationSeverity::Pass);

        let freshness = checks
            .iter()
            .find(|c| c.check_code == "DOC_FRESHNESS_INTEGRITY")
            .unwrap();
        assert_eq!(freshness.severity, VerificationSeverity::Red);

        let commercial = checks
            .iter()
            .find(|c| c.check_code == "COMMERCIAL_STATUS")
            .unwrap();
        assert_eq!(commercial.severity, VerificationSeverity::Red);
    }
}
